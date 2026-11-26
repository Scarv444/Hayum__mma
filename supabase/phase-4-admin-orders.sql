-- =====================================================================
-- HAYUM  ·  Phase 4, Step 1  ·  Admin order management  ·  FOR REVIEW — NOT YET RUN
--
-- WHAT THIS DOES (plain English)
--   * Adds an audit log (order_events): every order creation, payment decision, status change and
--     cancellation is recorded with who did it and when. Nobody can edit it from the website.
--   * Adds admin-only verification details (order_admin_details): the bank/UPI reference you matched,
--     the amount received, who verified, when, and a private note. Customers can NOT read this table.
--   * Adds the ONLY ways to change an order's payment / fulfilment status:
--         admin_set_payment()     admin: mark Paid or Payment Failed
--         admin_set_fulfilment()  admin: Confirmed -> Packed -> Shipped -> Out for delivery -> Delivered
--         admin_cancel_order()    admin: cancel an UNPAID order
--         retry_payment()         customer: after "Payment failed", go back to awaiting payment
--         admin_reopen_payment()  admin: same thing on the customer's behalf (e.g. they ask on WhatsApp)
--         mark_payment_proof_sent() (replaced) customer: "I've sent my screenshot" -> proof_sent (never paid)
--   * Removes the old direct "admin can UPDATE status columns" permission and policy, and adds a database
--     lock on those columns as a second layer.
--
-- WHAT THIS DOES NOT DO
--   * No stock deduction, no payment gateway, no UI, no change to create_order(), carts, products or analytics.
--   * It does NOT make anyone an admin. That is a separate one-time script: phase-4-make-admin.sql.
--
-- How to run (after review): Supabase Dashboard -> SQL Editor -> paste -> Run.
-- One transaction: if anything fails, nothing is applied. Safe to re-run.
-- Requires Phase 1 and Phase 3 to have been run (checked below).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- PREFLIGHT
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  if to_regclass('public.orders') is null or to_regclass('public.order_items') is null then
    raise exception 'Preflight: orders / order_items not found. Run phase-1-migration.sql first.';
  end if;
  if to_regprocedure('public.is_admin()') is null or to_regprocedure('public.set_updated_at()') is null then
    raise exception 'Preflight: Phase 1 helper functions not found. Run phase-1-migration.sql first.';
  end if;
  if to_regprocedure('public.create_order(jsonb,jsonb,text)') is null
     or to_regprocedure('public.mark_payment_proof_sent(text)') is null then
    raise exception 'Preflight: Phase 3 functions not found. Run phase-3-orders.sql first.';
  end if;

  -- our table names must be free, or already ours (identified by a column only we create)
  for r in select * from (values ('order_events', 'event_type'), ('order_admin_details', 'amount_received')) as t(tbl, marker)
  loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = r.tbl)
       and not exists (select 1 from information_schema.columns
                       where table_schema = 'public' and table_name = r.tbl and column_name = r.marker) then
      raise exception 'Preflight: public.% already exists with a different structure. Not touching it.', r.tbl;
    end if;
  end loop;

  -- functions with our names must be ours (phase-4), or - for the one we replace - the Phase 3 original
  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('admin_set_payment', 'admin_set_fulfilment', 'admin_cancel_order', 'retry_payment', 'admin_reopen_payment',
                        'mark_payment_proof_sent', 'orders_guard_status', 'orders_log_created')
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') not in ('hayum-phase-4')
       and not (r.proname = 'mark_payment_proof_sent' and coalesce(obj_description(r.oid, 'pg_proc'), '') = 'hayum-phase-3') then
      raise exception 'Preflight: function public.%() already exists and is not from HAYUM. Not overwriting it.', r.proname;
    end if;
  end loop;

  -- trigger names must be free or ours
  if exists (select 1 from pg_trigger t where t.tgrelid = 'public.orders'::regclass and not t.tgisinternal
               and t.tgname in ('orders_guard_status', 'orders_log_created')
               and t.tgfoid <> coalesce(to_regproc('public.' || t.tgname)::oid, 0::oid)) then
    raise exception 'Preflight: a trigger named orders_guard_status / orders_log_created exists on orders and is not ours.';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. order_events: the audit log. Append-only: nobody gets INSERT/UPDATE/DELETE from the website;
--    rows are written only by the functions/triggers below. Only admins can read it.
-- ---------------------------------------------------------------------
create table if not exists public.order_events (
  id               bigint generated always as identity primary key,
  created_at       timestamptz not null default now(),
  order_id         uuid references public.orders(id) on delete set null,   -- kept even if an order is ever removed
  order_number     text not null,
  event_type       text not null check (event_type in
                     ('order_created','proof_sent','payment_paid','payment_failed','payment_retry',
                      'fulfilment_changed','order_cancelled','manual_change')),
  actor_id         uuid references auth.users(id) on delete set null,       -- null = system / SQL editor
  actor_role       text not null check (actor_role in ('customer','admin','system')),
  payment_from     text,
  payment_to       text,
  fulfilment_from  text,
  fulfilment_to    text,
  note             text check (note is null or char_length(note) <= 1000),
  details          jsonb not null default '{}'::jsonb check (pg_column_size(details) <= 2048)
);
create index if not exists order_events_order_idx on public.order_events (order_id, created_at);
create index if not exists order_events_time_idx  on public.order_events (created_at desc);

-- ---------------------------------------------------------------------
-- 2. order_admin_details: payment-verification facts and the private admin note.
--    A separate table (not columns on orders) because customers can read every column of their own
--    orders row; these must stay private. One row per order, written only by admin_set_payment() etc.
-- ---------------------------------------------------------------------
create table if not exists public.order_admin_details (
  order_id            uuid primary key references public.orders(id) on delete cascade,
  payment_reference   text check (payment_reference is null or char_length(payment_reference) between 4 and 100),  -- bank / UPI reference (UTR) the admin matched
  amount_received     int  check (amount_received is null or amount_received >= 0),                               -- rupees, as seen in the bank
  payment_verified_by uuid references auth.users(id) on delete set null,
  payment_verified_at timestamptz,
  admin_note          text check (admin_note is null or char_length(admin_note) <= 1000),
  updated_at          timestamptz not null default now()
);
drop trigger if exists order_admin_details_set_updated_at on public.order_admin_details;
create trigger order_admin_details_set_updated_at before update on public.order_admin_details
  for each row execute function public.set_updated_at();

-- read access for admins only; no write access for anyone from the website
revoke all on public.order_events, public.order_admin_details from anon, authenticated;
grant select on public.order_events, public.order_admin_details to authenticated;
alter table public.order_events        enable row level security;
alter table public.order_admin_details enable row level security;
drop policy if exists "events: admin read"  on public.order_events;
drop policy if exists "details: admin read" on public.order_admin_details;
create policy "events: admin read"  on public.order_events        for select to authenticated using ((select public.is_admin()));
create policy "details: admin read" on public.order_admin_details for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- 3. Remove the unsafe direct admin update. After this, nobody (not even an admin) can change
--    payment_status / fulfilment_status / paid_at with a plain UPDATE from the website.
-- ---------------------------------------------------------------------
revoke update on public.orders from anon, authenticated;      -- table and column privileges
drop policy if exists "orders: admin update" on public.orders;

-- Second layer: even if those permissions were ever re-granted (e.g. by re-running Phase 1), a signed-in
-- user can only change these three columns through the functions below (they raise a one-transaction flag).
-- Changes made with no signed-in user (Supabase SQL Editor / service role) are allowed but logged as 'manual_change'.
create or replace function public.orders_guard_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('hayum.status_change', true) = 'on' then
    return new;                                                    -- one of our functions; it writes its own event
  elsif auth.uid() is not null then
    raise exception 'HYM:LOCKED:Order status can only be changed through the admin actions.';
  end if;
  insert into public.order_events (order_id, order_number, event_type, actor_role,
                                   payment_from, payment_to, fulfilment_from, fulfilment_to, details)
  values (old.id, old.order_number, 'manual_change', 'system',
          old.payment_status, new.payment_status, old.fulfilment_status, new.fulfilment_status,
          jsonb_build_object('paid_at_from', old.paid_at, 'paid_at_to', new.paid_at));
  return new;
end;
$$;
comment on function public.orders_guard_status() is 'hayum-phase-4';

drop trigger if exists orders_guard_status on public.orders;
create trigger orders_guard_status before update on public.orders
  for each row
  when (old.payment_status is distinct from new.payment_status
     or old.fulfilment_status is distinct from new.fulfilment_status
     or old.paid_at is distinct from new.paid_at)
  execute function public.orders_guard_status();

-- Every new order gets an 'order_created' event automatically (create_order() is not modified).
create or replace function public.orders_log_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, payment_to, fulfilment_to)
  values (new.id, new.order_number, 'order_created', new.user_id, 'customer', new.payment_status, new.fulfilment_status);
  return new;
end;
$$;
comment on function public.orders_log_created() is 'hayum-phase-4';

drop trigger if exists orders_log_created on public.orders;
create trigger orders_log_created after insert on public.orders
  for each row execute function public.orders_log_created();

-- Orders that already exist get a (marked) 'order_created' event so every order has a history.
insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, created_at, details)
select o.id, o.order_number, 'order_created', o.user_id, 'customer', o.created_at, '{"backfilled": true}'::jsonb
  from public.orders o
 where not exists (select 1 from public.order_events e where e.order_id = o.id and e.event_type = 'order_created');

-- ---------------------------------------------------------------------
-- 4. admin_set_payment: mark Paid or Payment Failed.
--
--    Allowed:  awaiting_payment | proof_sent | failed  -> paid     (needs reference + the exact amount seen in the bank)
--              awaiting_payment | proof_sent           -> failed   (needs a reason)
--              paid -> failed ("I marked it paid by mistake"), only while nothing is packed/shipped yet (needs a reason)
--    Never:    a cancelled order, or setting the same status twice.
--    paid_at is set to now() by this function when marking Paid (and cleared if a Paid is reverted).
--    A payment screenshot is never evidence: the admin must type the reference and amount from the bank/UPI account.
-- ---------------------------------------------------------------------
create or replace function public.admin_set_payment(
  p_order_number     text,
  p_decision         text,                 -- 'paid' | 'failed'
  p_reference        text default null,
  p_note             text default null,
  p_amount_received  int  default null,
  p_expected_payment text default null     -- optional guard: refuse if the order is no longer in this payment status
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_o    public.orders%rowtype;
  v_ref  text := nullif(btrim(coalesce(p_reference, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_paid_at timestamptz;
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if not public.is_admin() then raise exception 'HYM:FORBIDDEN:Admin access only.'; end if;
  if coalesce(p_decision, '') not in ('paid', 'failed') then raise exception 'HYM:INVALID:Decision must be paid or failed.'; end if;
  if v_note is not null and char_length(v_note) > 1000 then raise exception 'HYM:INVALID:The note is too long (max 1000 characters).'; end if;
  if v_ref  is not null and char_length(v_ref) not between 4 and 100 then raise exception 'HYM:INVALID:The payment reference must be 4 to 100 characters.'; end if;

  select * into v_o from public.orders where order_number = p_order_number for update;      -- lock: no two admins at once
  if not found then raise exception 'HYM:NOT_FOUND:Order not found.'; end if;
  if p_expected_payment is not null and v_o.payment_status <> p_expected_payment then
    raise exception 'HYM:STALE:This order was just updated (now %). Refresh and check again.', v_o.payment_status;
  end if;
  if v_o.fulfilment_status = 'cancelled' then raise exception 'HYM:STATE:This order is cancelled.'; end if;
  if v_o.payment_status = p_decision then raise exception 'HYM:STATE:This order is already marked %.', p_decision; end if;

  if p_decision = 'paid' then
    if v_o.payment_status not in ('awaiting_payment', 'proof_sent', 'failed') then
      raise exception 'HYM:STATE:An order that is % cannot be marked paid.', v_o.payment_status;
    end if;
    if v_ref is null then raise exception 'HYM:INVALID:Enter the bank / UPI reference you matched before marking Paid.'; end if;
    if p_amount_received is null then raise exception 'HYM:INVALID:Enter the amount you received before marking Paid.'; end if;
    if p_amount_received <> v_o.total then
      raise exception 'HYM:AMOUNT:You entered % but this order is for %. Check the bank amount; if it is wrong, mark the payment Failed instead.', p_amount_received, v_o.total;
    end if;
    v_paid_at := now();
  else
    if v_o.payment_status = 'paid' then
      if v_o.fulfilment_status not in ('pending', 'confirmed') then
        raise exception 'HYM:STATE:This order is already %. A payment can no longer be marked failed here.', v_o.fulfilment_status;
      end if;
    elsif v_o.payment_status not in ('awaiting_payment', 'proof_sent') then
      raise exception 'HYM:STATE:An order that is % cannot be marked failed.', v_o.payment_status;
    end if;
    if v_note is null or char_length(v_note) < 3 then raise exception 'HYM:INVALID:Enter a reason for marking the payment failed.'; end if;
    v_paid_at := null;
  end if;

  perform set_config('hayum.status_change', 'on', true);
  update public.orders set payment_status = p_decision, paid_at = v_paid_at where id = v_o.id;
  perform set_config('hayum.status_change', 'off', true);

  insert into public.order_admin_details (order_id, payment_reference, amount_received, payment_verified_by, payment_verified_at, admin_note)
  values (v_o.id, v_ref, case when p_decision = 'paid' then p_amount_received end, v_uid, now(), v_note)
  on conflict (order_id) do update
    set payment_reference   = excluded.payment_reference,
        amount_received     = excluded.amount_received,
        payment_verified_by = excluded.payment_verified_by,
        payment_verified_at = excluded.payment_verified_at,
        admin_note          = coalesce(excluded.admin_note, public.order_admin_details.admin_note);

  insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, payment_from, payment_to, note, details)
  values (v_o.id, v_o.order_number, case when p_decision = 'paid' then 'payment_paid' else 'payment_failed' end, v_uid, 'admin',
          v_o.payment_status, p_decision, v_note,
          jsonb_build_object('reference', v_ref, 'amount_received', p_amount_received, 'order_total', v_o.total));

  return jsonb_build_object('order_number', v_o.order_number, 'payment_status', p_decision,
                            'fulfilment_status', v_o.fulfilment_status, 'paid_at', v_paid_at);
end;
$$;
comment on function public.admin_set_payment(text, text, text, text, int, text) is 'hayum-phase-4';

-- ---------------------------------------------------------------------
-- 5. admin_set_fulfilment: confirmed -> packed -> shipped -> out_for_delivery -> delivered.
--    Only for orders whose payment is Paid (so also Delivered needs Paid). Forward only; a stage may be skipped
--    (e.g. packed -> delivered); never backwards; never for cancelled orders; Delivered is final.
-- ---------------------------------------------------------------------
create or replace function public.admin_set_fulfilment(
  p_order_number        text,
  p_status              text,
  p_note                text default null,
  p_expected_fulfilment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_order constant text[] := array['pending', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
  v_uid  uuid := auth.uid();
  v_o    public.orders%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if not public.is_admin() then raise exception 'HYM:FORBIDDEN:Admin access only.'; end if;
  if coalesce(p_status, '') not in ('confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered') then
    raise exception 'HYM:INVALID:Status must be confirmed, packed, shipped, out_for_delivery or delivered.';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then raise exception 'HYM:INVALID:The note is too long (max 1000 characters).'; end if;

  select * into v_o from public.orders where order_number = p_order_number for update;
  if not found then raise exception 'HYM:NOT_FOUND:Order not found.'; end if;
  if p_expected_fulfilment is not null and v_o.fulfilment_status <> p_expected_fulfilment then
    raise exception 'HYM:STALE:This order was just updated (now %). Refresh and check again.', v_o.fulfilment_status;
  end if;
  if v_o.fulfilment_status = 'cancelled' then raise exception 'HYM:STATE:This order is cancelled.'; end if;
  if v_o.payment_status <> 'paid' then
    raise exception 'HYM:NOT_PAID:Payment must be confirmed as Paid before this order can move forward (it is %).', v_o.payment_status;
  end if;
  if array_position(c_order, p_status) <= array_position(c_order, v_o.fulfilment_status) then
    raise exception 'HYM:STATE:An order that is % cannot be set back to %.', v_o.fulfilment_status, p_status;
  end if;

  perform set_config('hayum.status_change', 'on', true);
  update public.orders set fulfilment_status = p_status where id = v_o.id;
  perform set_config('hayum.status_change', 'off', true);

  if v_note is not null then
    insert into public.order_admin_details (order_id, admin_note) values (v_o.id, v_note)
    on conflict (order_id) do update set admin_note = excluded.admin_note;
  end if;
  insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, fulfilment_from, fulfilment_to, note)
  values (v_o.id, v_o.order_number, 'fulfilment_changed', v_uid, 'admin', v_o.fulfilment_status, p_status, v_note);

  return jsonb_build_object('order_number', v_o.order_number, 'payment_status', v_o.payment_status, 'fulfilment_status', p_status);
end;
$$;
comment on function public.admin_set_fulfilment(text, text, text, text) is 'hayum-phase-4';

-- ---------------------------------------------------------------------
-- 6. admin_cancel_order: cancel an UNPAID order that has not been processed (needs a reason).
--    Paid orders cannot be cancelled here (that will be a refund process, later).
-- ---------------------------------------------------------------------
create or replace function public.admin_cancel_order(
  p_order_number     text,
  p_reason           text,
  p_expected_payment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_o      public.orders%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if not public.is_admin() then raise exception 'HYM:FORBIDDEN:Admin access only.'; end if;
  if v_reason is null or char_length(v_reason) < 3 then raise exception 'HYM:INVALID:Enter a reason for cancelling.'; end if;
  if char_length(v_reason) > 1000 then raise exception 'HYM:INVALID:The reason is too long (max 1000 characters).'; end if;

  select * into v_o from public.orders where order_number = p_order_number for update;
  if not found then raise exception 'HYM:NOT_FOUND:Order not found.'; end if;
  if p_expected_payment is not null and v_o.payment_status <> p_expected_payment then
    raise exception 'HYM:STALE:This order was just updated (now %). Refresh and check again.', v_o.payment_status;
  end if;
  if v_o.fulfilment_status = 'cancelled' then raise exception 'HYM:STATE:This order is already cancelled.'; end if;
  if v_o.payment_status not in ('awaiting_payment', 'proof_sent', 'failed') then
    raise exception 'HYM:STATE:A % order cannot be cancelled here.', v_o.payment_status;
  end if;
  if v_o.fulfilment_status <> 'pending' then
    raise exception 'HYM:STATE:An order that is % cannot be cancelled.', v_o.fulfilment_status;
  end if;

  perform set_config('hayum.status_change', 'on', true);
  update public.orders set fulfilment_status = 'cancelled' where id = v_o.id;
  perform set_config('hayum.status_change', 'off', true);

  insert into public.order_admin_details (order_id, admin_note) values (v_o.id, v_reason)
  on conflict (order_id) do update set admin_note = excluded.admin_note;
  insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, fulfilment_from, fulfilment_to, payment_from, note)
  values (v_o.id, v_o.order_number, 'order_cancelled', v_uid, 'admin', v_o.fulfilment_status, 'cancelled', v_o.payment_status, v_reason);

  return jsonb_build_object('order_number', v_o.order_number, 'payment_status', v_o.payment_status, 'fulfilment_status', 'cancelled');
end;
$$;
comment on function public.admin_cancel_order(text, text, text) is 'hayum-phase-4';

-- ---------------------------------------------------------------------
-- 7. retry_payment: the CUSTOMER's way back after "Payment failed".
--    Only on their own order, only when payment is 'failed' and the order is not cancelled/processed.
--    It returns the order to 'awaiting_payment' (so they can pay again and send proof again) and clears the
--    previous verification details (the audit log keeps the history). Max 5 retries per order.
-- ---------------------------------------------------------------------
create or replace function public.retry_payment(p_order_number text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_o   public.orders%rowtype;
  v_n   int;
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;

  select * into v_o from public.orders where order_number = p_order_number and user_id = v_uid for update;
  if not found then raise exception 'HYM:NOT_FOUND:We could not find that order.'; end if;
  if v_o.fulfilment_status <> 'pending' then raise exception 'HYM:STATE:This order can no longer be paid.'; end if;
  if v_o.payment_status <> 'failed' then raise exception 'HYM:STATE:Payment can only be retried after it has failed.'; end if;

  select count(*) into v_n from public.order_events where order_id = v_o.id and event_type = 'payment_retry';
  if v_n >= 5 then raise exception 'HYM:RATE:Too many payment retries for this order. Please contact us on WhatsApp.'; end if;

  perform set_config('hayum.status_change', 'on', true);
  update public.orders set payment_status = 'awaiting_payment', paid_at = null, payment_proof_sent_at = null where id = v_o.id;
  perform set_config('hayum.status_change', 'off', true);

  update public.order_admin_details
     set payment_reference = null, amount_received = null, payment_verified_by = null, payment_verified_at = null
   where order_id = v_o.id;
  insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, payment_from, payment_to)
  values (v_o.id, v_o.order_number, 'payment_retry', v_uid, 'customer', 'failed', 'awaiting_payment');

  return jsonb_build_object('order_number', v_o.order_number, 'payment_status', 'awaiting_payment');
end;
$$;
comment on function public.retry_payment(text) is 'hayum-phase-4';

-- ---------------------------------------------------------------------
-- 7b. admin_reopen_payment: the ADMIN's way to do the same on a customer's behalf (e.g. they message
--     "I paid again" on WhatsApp). Same rule: only a 'failed', not-cancelled, not-yet-processed order goes
--     back to 'awaiting_payment'. No retry cap for admins. The audit log records who did it.
-- ---------------------------------------------------------------------
create or replace function public.admin_reopen_payment(p_order_number text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_o    public.orders%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if not public.is_admin() then raise exception 'HYM:FORBIDDEN:Admin access only.'; end if;
  if v_note is not null and char_length(v_note) > 1000 then raise exception 'HYM:INVALID:The note is too long (max 1000 characters).'; end if;

  select * into v_o from public.orders where order_number = p_order_number for update;
  if not found then raise exception 'HYM:NOT_FOUND:Order not found.'; end if;
  if v_o.fulfilment_status <> 'pending' then raise exception 'HYM:STATE:This order can no longer be reopened for payment.'; end if;
  if v_o.payment_status <> 'failed' then raise exception 'HYM:STATE:Only an order whose payment failed can be reopened.'; end if;

  perform set_config('hayum.status_change', 'on', true);
  update public.orders set payment_status = 'awaiting_payment', paid_at = null, payment_proof_sent_at = null where id = v_o.id;
  perform set_config('hayum.status_change', 'off', true);

  update public.order_admin_details
     set payment_reference = null, amount_received = null, payment_verified_by = null, payment_verified_at = null,
         admin_note = coalesce(v_note, admin_note)
   where order_id = v_o.id;
  insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, payment_from, payment_to, note)
  values (v_o.id, v_o.order_number, 'payment_retry', v_uid, 'admin', 'failed', 'awaiting_payment', v_note);

  return jsonb_build_object('order_number', v_o.order_number, 'payment_status', 'awaiting_payment');
end;
$$;
comment on function public.admin_reopen_payment(text, text) is 'hayum-phase-4';

-- ---------------------------------------------------------------------
-- 8. mark_payment_proof_sent (REPLACES the Phase 3 version, same name and signature, so the website keeps working).
--    Same promise as before: the customer can only move their own order awaiting_payment -> proof_sent.
--    It can never mark anything Paid. New: it now writes an audit event, and cooperates with the status lock.
-- ---------------------------------------------------------------------
create or replace function public.mark_payment_proof_sent(p_order_number text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_o   public.orders%rowtype;
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;

  select * into v_o from public.orders where order_number = p_order_number and user_id = v_uid for update;
  if not found or v_o.fulfilment_status = 'cancelled' or v_o.payment_status not in ('awaiting_payment', 'proof_sent') then
    raise exception 'HYM:NOT_FOUND:We could not find an order awaiting payment with that number.';
  end if;
  if v_o.payment_status = 'proof_sent' then return; end if;               -- already noted: nothing to do

  perform set_config('hayum.status_change', 'on', true);
  update public.orders set payment_status = 'proof_sent', payment_proof_sent_at = coalesce(payment_proof_sent_at, now()) where id = v_o.id;
  perform set_config('hayum.status_change', 'off', true);

  insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, payment_from, payment_to)
  values (v_o.id, v_o.order_number, 'proof_sent', v_uid, 'customer', 'awaiting_payment', 'proof_sent');
end;
$$;
comment on function public.mark_payment_proof_sent(text) is 'hayum-phase-4';

-- ---------------------------------------------------------------------
-- 9. Who may call what. Supabase gives EXECUTE to everyone by default, so remove that first.
--    Admin functions are callable by any signed-in user but REFUSE unless is_admin() (see FORBIDDEN above).
--    Trigger functions are not callable by anyone from the website.
-- ---------------------------------------------------------------------
revoke all on function public.admin_set_payment(text, text, text, text, int, text)  from public, anon, authenticated;
revoke all on function public.admin_set_fulfilment(text, text, text, text)           from public, anon, authenticated;
revoke all on function public.admin_cancel_order(text, text, text)                   from public, anon, authenticated;
revoke all on function public.retry_payment(text)                                    from public, anon, authenticated;
revoke all on function public.admin_reopen_payment(text, text)                       from public, anon, authenticated;
revoke all on function public.mark_payment_proof_sent(text)                          from public, anon, authenticated;
revoke all on function public.orders_guard_status()                                  from public, anon, authenticated;
revoke all on function public.orders_log_created()                                   from public, anon, authenticated;

grant execute on function public.admin_set_payment(text, text, text, text, int, text) to authenticated;
grant execute on function public.admin_set_fulfilment(text, text, text, text)          to authenticated;
grant execute on function public.admin_cancel_order(text, text, text)                  to authenticated;
grant execute on function public.retry_payment(text)                                   to authenticated;
grant execute on function public.admin_reopen_payment(text, text)                      to authenticated;
grant execute on function public.mark_payment_proof_sent(text)                         to authenticated;

commit;

-- =====================================================================
-- AFTER RUNNING (optional sanity checks):
--   select proname, prosecdef from pg_proc where proname in
--     ('admin_set_payment','admin_set_fulfilment','admin_cancel_order','retry_payment','admin_reopen_payment','mark_payment_proof_sent');
--                                                                    -- 6 rows, all prosecdef = true
--   select count(*) from public.order_events;                         -- >= number of existing orders
--   select has_column_privilege('authenticated','public.orders','payment_status','UPDATE');   -- false
-- =====================================================================
