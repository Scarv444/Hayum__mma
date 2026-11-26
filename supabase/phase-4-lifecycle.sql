-- =====================================================================
-- HAYUM  ·  Phase 4  ·  Customer cancellation of UNPAID orders + shipment tracking  ·  FOR REVIEW — NOT YET RUN
--
-- WHAT THIS DOES (plain English)
--   1. cancel_my_order(order number): a signed-in customer can cancel THEIR OWN order, but only while it is still
--      unpaid (Awaiting payment, or Payment failed) and nothing has been processed. Once the customer has said
--      "I have paid" (Verifying payment) or the payment is confirmed, it can no longer be cancelled this way.
--      Matches the Returns & Refunds page ("you can cancel an unpaid order yourself").
--   2. Two new columns on orders: tracking_carrier and tracking_number, so customers can see where their parcel is.
--      Customers can read them (they already read their own order rows) but cannot write them.
--   3. admin_set_tracking(order number, carrier, tracking number): admin only; for a PAID order that is Packed,
--      Shipped or Out for delivery. Writes a line in the order history.
--
-- WHAT THIS DOES NOT DO
--   * No refunds (the shop has none), no changes to payments, stock, create_order() or any existing policy/grant.
--   * Existing orders are untouched (their tracking columns are simply empty).
--
-- Safe to run BEFORE or AFTER deploying the website code: the site falls back gracefully if these columns are missing.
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
  if to_regclass('public.orders') is null or to_regclass('public.order_events') is null then
    raise exception 'Preflight: orders / order_events not found. Run phase-1 and phase-4-admin-orders first.';
  end if;
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'Preflight: public.is_admin() not found. Run phase-1-migration.sql first.';
  end if;
  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('cancel_my_order', 'admin_set_tracking')
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') <> 'hayum-phase-4-lifecycle' then
      raise exception 'Preflight: function public.%() already exists and is not from HAYUM. Not overwriting it.', r.proname;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 1. tracking columns (empty for every existing order)
--    Customers have no UPDATE permission on orders, so they cannot write these;
--    admin_set_tracking() below is the only writer.
-- ---------------------------------------------------------------------
alter table public.orders
  add column if not exists tracking_carrier text check (tracking_carrier is null or char_length(tracking_carrier) between 1 and 60),
  add column if not exists tracking_number  text check (tracking_number  is null or char_length(tracking_number)  between 1 and 100);

-- ---------------------------------------------------------------------
-- 2. cancel_my_order: customer cancels their own UNPAID order
-- ---------------------------------------------------------------------
create or replace function public.cancel_my_order(p_order_number text)
returns jsonb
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
  if not found then raise exception 'HYM:NOT_FOUND:We could not find that order.'; end if;
  if v_o.fulfilment_status = 'cancelled' then raise exception 'HYM:STATE:This order is already cancelled.'; end if;
  if v_o.payment_status not in ('awaiting_payment', 'failed') or v_o.fulfilment_status <> 'pending' then
    raise exception 'HYM:STATE:This order can no longer be cancelled here. Please message us on WhatsApp.';
  end if;

  perform set_config('hayum.status_change', 'on', true);
  update public.orders set fulfilment_status = 'cancelled' where id = v_o.id;
  perform set_config('hayum.status_change', 'off', true);

  insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, payment_from, fulfilment_from, fulfilment_to, note)
  values (v_o.id, v_o.order_number, 'order_cancelled', v_uid, 'customer', v_o.payment_status, v_o.fulfilment_status, 'cancelled', 'Cancelled by the customer');

  return jsonb_build_object('order_number', v_o.order_number, 'fulfilment_status', 'cancelled');
end;
$$;
comment on function public.cancel_my_order(text) is 'hayum-phase-4-lifecycle';

-- ---------------------------------------------------------------------
-- 3. admin_set_tracking
-- ---------------------------------------------------------------------
create or replace function public.admin_set_tracking(p_order_number text, p_carrier text, p_tracking text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_o       public.orders%rowtype;
  v_carrier text := nullif(btrim(coalesce(p_carrier, '')), '');
  v_track   text := nullif(btrim(coalesce(p_tracking, '')), '');
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if not public.is_admin() then raise exception 'HYM:FORBIDDEN:Admin access only.'; end if;
  if v_carrier is null or char_length(v_carrier) > 60  then raise exception 'HYM:INVALID:Enter the courier name (up to 60 characters).'; end if;
  if v_track   is null or char_length(v_track)   > 100 then raise exception 'HYM:INVALID:Enter the tracking number (up to 100 characters).'; end if;

  select * into v_o from public.orders where order_number = p_order_number for update;
  if not found then raise exception 'HYM:NOT_FOUND:Order not found.'; end if;
  if v_o.fulfilment_status = 'cancelled' then raise exception 'HYM:STATE:This order is cancelled.'; end if;
  if v_o.payment_status <> 'paid' then raise exception 'HYM:NOT_PAID:Payment must be confirmed as Paid first.'; end if;
  if v_o.fulfilment_status not in ('packed', 'shipped', 'out_for_delivery') then
    raise exception 'HYM:STATE:Tracking can be added once the order is Packed, Shipped or Out for delivery.';
  end if;

  update public.orders set tracking_carrier = v_carrier, tracking_number = v_track where id = v_o.id;

  insert into public.order_events (order_id, order_number, event_type, actor_id, actor_role, fulfilment_from, fulfilment_to, note)
  values (v_o.id, v_o.order_number, 'fulfilment_changed', v_uid, 'admin', v_o.fulfilment_status, v_o.fulfilment_status, 'Tracking: ' || v_carrier || ' ' || v_track);

  return jsonb_build_object('order_number', v_o.order_number, 'tracking_carrier', v_carrier, 'tracking_number', v_track);
end;
$$;
comment on function public.admin_set_tracking(text, text, text) is 'hayum-phase-4-lifecycle';

-- Supabase gives EXECUTE to everyone by default: remove that, then let signed-in users CALL them.
-- cancel_my_order only ever touches the caller's own order; admin_set_tracking refuses non-admins.
revoke all on function public.cancel_my_order(text)                    from public, anon, authenticated;
revoke all on function public.admin_set_tracking(text, text, text)     from public, anon, authenticated;
grant execute on function public.cancel_my_order(text)                 to authenticated;
grant execute on function public.admin_set_tracking(text, text, text)  to authenticated;

commit;

-- =====================================================================
-- AFTER RUNNING (optional sanity checks):
--   select proname, prosecdef from pg_proc where proname in ('cancel_my_order', 'admin_set_tracking');   -- 2 rows, prosecdef = true
--   select column_name from information_schema.columns
--    where table_name = 'orders' and column_name in ('tracking_carrier', 'tracking_number');             -- 2 rows
--   select has_column_privilege('authenticated', 'public.orders', 'tracking_number', 'UPDATE');          -- false
--   select has_function_privilege('anon', 'public.cancel_my_order(text)', 'EXECUTE');                    -- false
-- =====================================================================
