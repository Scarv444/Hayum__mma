-- =====================================================================
-- HAYUM  ·  Phase 4  ·  Order-confirmation email tracking  ·  FOR REVIEW — NOT YET RUN
--
-- WHAT THIS DOES (plain English)
--   The website will email the customer "Order Confirmed" right after an admin marks their payment Paid.
--   The email itself is sent by the website's server (Resend). This file only adds the bookkeeping that makes
--   that safe:
--   * order_emails: one row per order recording the email's state: pending -> sending -> sent / failed,
--     how many attempts, the last error and Resend's message id. Only admins can read it; nobody can edit it
--     from the website.
--   * admin_claim_confirmation_email(order number): admin only. Hands out the email's contents to EXACTLY ONE
--     caller at a time. It refuses unless the order is Paid, refuses if the email was already sent, and refuses
--     if another attempt started in the last 5 minutes. This is what stops a double click from sending twice.
--   * admin_finish_confirmation_email(order number, ok, message id, error): records how the send went.
--
-- WHAT THIS DOES NOT DO
--   * Does not change orders, payments, create_order(), admin_set_payment() or any existing policy.
--   * An email problem can never undo or block a confirmed payment: the payment is saved first, separately.
--   * No keys are stored here. The Resend key lives only in the website server's environment.
--
-- How to run (after review): Supabase Dashboard -> SQL Editor -> paste -> Run.
-- One transaction: if anything fails, nothing is applied. Safe to re-run.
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
  if to_regprocedure('public.admin_set_payment(text,text,text,text,int,text)') is null then
    raise exception 'Preflight: admin_set_payment() not found. Run phase-4-admin-orders.sql first.';
  end if;
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'order_emails')
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'order_emails' and column_name = 'claimed_at') then
    raise exception 'Preflight: public.order_emails already exists with a different structure. Not touching it.';
  end if;
  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('admin_claim_confirmation_email', 'admin_finish_confirmation_email')
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') <> 'hayum-phase-4-email' then
      raise exception 'Preflight: function public.%() already exists and is not from HAYUM. Not overwriting it.', r.proname;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 1. order_emails: one row per (order, kind). Today the only kind is the "order confirmed" email.
-- ---------------------------------------------------------------------
create table if not exists public.order_emails (
  order_id    uuid not null references public.orders(id) on delete cascade,
  kind        text not null check (kind in ('order_confirmed')),
  status      text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts    int  not null default 0,
  to_email    text,
  provider_id text check (provider_id is null or char_length(provider_id) <= 100),     -- Resend's message id
  last_error  text check (last_error is null or char_length(last_error) <= 500),
  claimed_at  timestamptz,                                                             -- when the current/last attempt started
  sent_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (order_id, kind)
);
drop trigger if exists order_emails_set_updated_at on public.order_emails;
create trigger order_emails_set_updated_at before update on public.order_emails
  for each row execute function public.set_updated_at();

revoke all on public.order_emails from anon, authenticated;
grant select on public.order_emails to authenticated;
alter table public.order_emails enable row level security;
drop policy if exists "order_emails: admin read" on public.order_emails;
create policy "order_emails: admin read" on public.order_emails for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- 2. admin_claim_confirmation_email
--    Returns {"claimed": false, "status": ...} when nothing should be sent, or {"claimed": true, ...the email's data}
--    for exactly one caller. Locks the order row first, so two clicks at the same moment are handled one after the other
--    (and also queue behind any payment change happening at that instant).
-- ---------------------------------------------------------------------
create or replace function public.admin_claim_confirmation_email(p_order_number text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_retry_after constant interval := interval '5 minutes';   -- an attempt stuck in "sending" this long may be retried
  v_uid   uuid := auth.uid();
  v_o     public.orders%rowtype;
  v_e     public.order_emails%rowtype;
  v_items jsonb;
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if not public.is_admin() then raise exception 'HYM:FORBIDDEN:Admin access only.'; end if;

  select * into v_o from public.orders where order_number = p_order_number for update;
  if not found then raise exception 'HYM:NOT_FOUND:Order not found.'; end if;
  if v_o.payment_status <> 'paid' or v_o.fulfilment_status = 'cancelled' then
    raise exception 'HYM:STATE:The confirmation email can only be sent for an order whose payment is confirmed (Paid).';
  end if;

  insert into public.order_emails (order_id, kind) values (v_o.id, 'order_confirmed')
  on conflict (order_id, kind) do nothing;
  select * into v_e from public.order_emails where order_id = v_o.id and kind = 'order_confirmed' for update;

  if v_e.status = 'sent' then
    return jsonb_build_object('claimed', false, 'status', 'sent');
  end if;
  if v_e.status = 'sending' and v_e.claimed_at is not null and v_e.claimed_at > now() - c_retry_after then
    return jsonb_build_object('claimed', false, 'status', 'sending');
  end if;
  if v_o.customer_email is null or btrim(v_o.customer_email) = '' then
    update public.order_emails set status = 'failed', last_error = 'This order has no customer email address.'
     where order_id = v_o.id and kind = 'order_confirmed';
    return jsonb_build_object('claimed', false, 'status', 'failed', 'error', 'This order has no customer email address.');
  end if;

  update public.order_emails
     set status = 'sending', attempts = attempts + 1, claimed_at = now(), to_email = v_o.customer_email, last_error = null
   where order_id = v_o.id and kind = 'order_confirmed';

  select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'qty', i.quantity, 'size', i.size, 'unit_price', i.unit_price)
                            order by i.created_at, i.id), '[]'::jsonb)
    into v_items from public.order_items i where i.order_id = v_o.id;

  return jsonb_build_object(
    'claimed', true,
    'to', v_o.customer_email,
    'order_number', v_o.order_number,
    'customer_name', v_o.customer_name,
    'items', v_items,
    'subtotal', v_o.subtotal, 'delivery_fee', v_o.delivery_fee, 'total', v_o.total,
    'address', v_o.shipping_address,
    'attempt', v_e.attempts + 1);
end;
$$;
comment on function public.admin_claim_confirmation_email(text) is 'hayum-phase-4-email';

-- ---------------------------------------------------------------------
-- 3. admin_finish_confirmation_email: record the outcome of the attempt that was claimed.
-- ---------------------------------------------------------------------
create or replace function public.admin_finish_confirmation_email(
  p_order_number text,
  p_ok           boolean,
  p_provider_id  text default null,
  p_error        text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if not public.is_admin() then raise exception 'HYM:FORBIDDEN:Admin access only.'; end if;

  select id into v_id from public.orders where order_number = p_order_number;
  if not found then raise exception 'HYM:NOT_FOUND:Order not found.'; end if;

  update public.order_emails
     set status      = case when coalesce(p_ok, false) then 'sent' else 'failed' end,
         sent_at     = case when coalesce(p_ok, false) then now() else sent_at end,
         provider_id = case when coalesce(p_ok, false) then left(p_provider_id, 100) else provider_id end,
         last_error  = case when coalesce(p_ok, false) then null else left(coalesce(nullif(btrim(p_error), ''), 'Unknown error'), 500) end
   where order_id = v_id and kind = 'order_confirmed' and status = 'sending';
  if not found then raise exception 'HYM:STATE:No email send is in progress for this order.'; end if;
end;
$$;
comment on function public.admin_finish_confirmation_email(text, boolean, text, text) is 'hayum-phase-4-email';

-- Supabase gives EXECUTE to everyone by default: remove that, then let signed-in users CALL them.
-- Non-admins are refused inside the functions (FORBIDDEN).
revoke all on function public.admin_claim_confirmation_email(text)                      from public, anon, authenticated;
revoke all on function public.admin_finish_confirmation_email(text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.admin_claim_confirmation_email(text)                      to authenticated;
grant execute on function public.admin_finish_confirmation_email(text, boolean, text, text) to authenticated;

commit;

-- =====================================================================
-- AFTER RUNNING (optional sanity checks):
--   select proname, prosecdef from pg_proc
--    where proname in ('admin_claim_confirmation_email', 'admin_finish_confirmation_email');   -- 2 rows, prosecdef = true
--   select has_table_privilege('authenticated', 'public.order_emails', 'INSERT');              -- false
--   select has_function_privilege('anon', 'public.admin_claim_confirmation_email(text)', 'EXECUTE');   -- false
-- =====================================================================
