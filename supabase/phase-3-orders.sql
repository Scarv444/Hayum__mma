-- =====================================================================
-- HAYUM  ·  Phase 3  ·  Real order persistence  ·  FOR REVIEW — NOT YET RUN
--
-- Adds (nothing is recreated or dropped):
--   1. order_items.size                  new column (which size/weight was bought)
--   2. public.create_order(...)          creates an order + its items in ONE transaction
--   3. public.mark_payment_proof_sent()  customer says "I've sent my payment screenshot"
--
-- Does NOT touch: categories, products, product_images, product_sizes, carts,
-- wishlist_items, profiles, analytics_events, or any RLS policy / table grant.
-- Customers still have NO direct INSERT/UPDATE on orders or order_items: the only
-- way in is create_order(), which re-reads every price and checks availability itself.
--
-- No service-role key is needed. Both functions run as SECURITY DEFINER (so they can
-- write to orders) but identify the customer ONLY through auth.uid(), i.e. the signed-in
-- user's own session. They cannot be called by anonymous visitors.
--
-- Stock is NOT deducted here (that happens after verified payment, later).
--
-- How to run: Supabase Dashboard → SQL Editor → paste → Run.
-- One transaction: if anything fails, nothing is applied. Safe to re-run.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- PREFLIGHT: stop (and change nothing) if Phase 1 / product sizes are missing,
-- or if a function with one of our names exists and is not ours.
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  if to_regclass('public.orders') is null or to_regclass('public.order_items') is null then
    raise exception 'Preflight: orders / order_items not found. Run phase-1-migration.sql first.';
  end if;
  if to_regclass('public.product_sizes') is null then
    raise exception 'Preflight: product_sizes not found. Run phase-2b-product-sizes.sql first.';
  end if;
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'Preflight: public.is_admin() not found. Run phase-1-migration.sql first.';
  end if;

  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('create_order', 'mark_payment_proof_sent')
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') <> 'hayum-phase-3' then
      raise exception 'Preflight: function public.%() already exists and is not from this migration. Not overwriting it.', r.proname;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 1. order_items.size  (existing rows get '' = "no size")
--    The existing "select" grant + "read own" policy already cover the new column.
-- ---------------------------------------------------------------------
alter table public.order_items
  add column if not exists size text not null default '' check (char_length(size) <= 20);

-- ---------------------------------------------------------------------
-- 2. create_order
--
--    p_items   : [{"id": "<product id>", "qty": 1, "size": "M - Medium"}, ...]
--                Anything else in an item (e.g. a price) is ignored.
--    p_address : {"name","house","address","pin","landmark","notes"}
--    p_phone   : customer contact number
--
--    Returns   : {order_number, subtotal, delivery_fee, total, created_at}
--    Errors    : message format  HYM:<CODE>:<text for the shopper>
--
--    Everything runs in the function's single transaction: a failure at any
--    point (even on the last item) leaves NO order and NO items behind.
-- ---------------------------------------------------------------------
create or replace function public.create_order(p_items jsonb, p_address jsonb, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_delivery   constant int := 100;     -- keep equal to DELIVERY in lib/catalogue.ts
  c_max_lines  constant int := 20;
  c_max_unpaid constant int := 10;      -- unpaid orders per user per hour (spam guard)

  v_uid     uuid := auth.uid();
  v_email   text;
  v_el      jsonb;
  v_qty     numeric;
  v_n       int;
  v_line    record;
  v_chk     record;
  v_prod    record;
  v_size    record;
  v_lines   jsonb := '[]'::jsonb;
  v_subtotal int := 0;
  v_mrp     int := 0;
  v_phone   text;
  v_name    text; v_house text; v_addr text; v_pin text; v_landmark text; v_notes text;
  v_order_id uuid;
  v_number  text;
  v_created timestamptz;
begin
  -- who --------------------------------------------------------------
  if v_uid is null then
    raise exception 'HYM:AUTH:Please log in to place an order.';
  end if;
  select email into v_email from auth.users where id = v_uid;

  -- shape of the items ----------------------------------------------
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'HYM:ITEMS:Your cart is empty.';
  end if;
  if jsonb_array_length(p_items) > c_max_lines then
    raise exception 'HYM:ITEMS:Too many items in one order.';
  end if;

  for v_el in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_el) <> 'object' or jsonb_typeof(v_el -> 'id') is distinct from 'string'
       or char_length(v_el ->> 'id') not between 1 and 100 then
      raise exception 'HYM:ITEMS:One of the items in your cart is invalid.';
    end if;
    if jsonb_typeof(v_el -> 'qty') is distinct from 'number' then
      raise exception 'HYM:QTY:Invalid quantity.';
    end if;
    v_qty := (v_el ->> 'qty')::numeric;
    if v_qty <> trunc(v_qty) or v_qty < 1 or v_qty > 10 then
      raise exception 'HYM:QTY:Quantity must be a whole number from 1 to 10.';
    end if;
    if v_el ? 'size' and jsonb_typeof(v_el -> 'size') not in ('string', 'null') then
      raise exception 'HYM:ITEMS:One of the items in your cart is invalid.';
    end if;
    if char_length(coalesce(v_el ->> 'size', '')) > 20 then
      raise exception 'HYM:SIZE:Invalid size.';
    end if;
  end loop;

  -- delivery details --------------------------------------------------
  if p_address is null or jsonb_typeof(p_address) <> 'object' then
    raise exception 'HYM:ADDRESS:Please enter your delivery details.';
  end if;
  v_name     := btrim(coalesce(p_address ->> 'name', ''));
  v_house    := btrim(coalesce(p_address ->> 'house', ''));
  v_addr     := btrim(coalesce(p_address ->> 'address', ''));
  v_pin      := btrim(coalesce(p_address ->> 'pin', ''));
  v_landmark := btrim(coalesce(p_address ->> 'landmark', ''));
  v_notes    := btrim(coalesce(p_address ->> 'notes', ''));
  if char_length(v_name) not between 2 and 100       then raise exception 'HYM:ADDRESS:Please enter your full name.'; end if;
  if char_length(v_house) not between 1 and 50       then raise exception 'HYM:ADDRESS:Please enter your house number.'; end if;
  if char_length(v_addr) not between 5 and 300       then raise exception 'HYM:ADDRESS:Please enter your address.'; end if;
  if v_pin !~ '^[0-9]{6}$'                           then raise exception 'HYM:ADDRESS:Enter a valid 6-digit area code.'; end if;
  if char_length(v_landmark) not between 2 and 100   then raise exception 'HYM:ADDRESS:Please enter a nearby landmark.'; end if;
  if char_length(v_notes) > 500                      then raise exception 'HYM:ADDRESS:Additional details are too long.'; end if;

  v_phone := regexp_replace(coalesce(p_phone, ''), '[\s\-]', '', 'g');
  if v_phone !~ '^\+?[0-9]{10,15}$' then
    raise exception 'HYM:PHONE:Please enter a valid phone number.';
  end if;

  -- spam guard ----------------------------------------------------------
  select count(*) into v_n from public.orders
   where user_id = v_uid and payment_status = 'awaiting_payment' and created_at > now() - interval '1 hour';
  if v_n >= c_max_unpaid then
    raise exception 'HYM:RATE:You have several unpaid orders already. Please complete or wait before placing another.';
  end if;

  -- products: authoritative data comes from the database only --------------
  -- (the same product + size listed twice is merged into one line)
  for v_line in
    select e.value ->> 'id' as pid,
           coalesce(e.value ->> 'size', '') as size,
           sum((e.value ->> 'qty')::numeric)::int as qty
      from jsonb_array_elements(p_items) with ordinality as e(value, ord)
     group by 1, 2
     order by min(e.ord)
  loop
    if v_line.qty > 10 then
      raise exception 'HYM:QTY:You can order at most 10 of one item.';
    end if;

    select id, name, price, mrp, status, stock into v_prod from public.products where id = v_line.pid;
    if not found or v_prod.status <> 'active' or v_prod.price is null or v_prod.mrp is null then
      raise exception 'HYM:PRODUCT:An item in your cart is no longer available. Please remove it and try again.';
    end if;
    if v_prod.stock is not null and v_prod.stock < v_line.qty then
      raise exception 'HYM:STOCK:% is %.', v_prod.name,
        case when v_prod.stock = 0 then 'out of stock' else 'low on stock: only ' || v_prod.stock || ' left' end;
    end if;

    select count(*) into v_n from public.product_sizes where product_id = v_prod.id;
    if v_n > 0 then
      select label, stock into v_size from public.product_sizes where product_id = v_prod.id and label = v_line.size;
      if not found then
        raise exception 'HYM:SIZE:Please choose a size for % (remove it from the cart and add it again).', v_prod.name;
      end if;
      if v_size.stock is not null and v_size.stock < v_line.qty then
        raise exception 'HYM:STOCK:% (%) is %.', v_prod.name, v_size.label,
          case when v_size.stock = 0 then 'out of stock' else 'low on stock: only ' || v_size.stock || ' left' end;
      end if;
    elsif v_line.size <> '' then
      raise exception 'HYM:SIZE:Invalid size for %.', v_prod.name;
    end if;

    v_lines    := v_lines || jsonb_build_object('pid', v_prod.id, 'name', v_prod.name, 'price', v_prod.price,
                                                'mrp', v_prod.mrp, 'qty', v_line.qty, 'size', v_line.size);
    v_subtotal := v_subtotal + v_prod.price * v_line.qty;
    v_mrp      := v_mrp      + v_prod.mrp   * v_line.qty;
  end loop;

  -- a tracked product-level stock must cover all its sizes together
  for v_chk in
    select l ->> 'pid' as pid, sum((l ->> 'qty')::int)::int as q
      from jsonb_array_elements(v_lines) l group by 1
  loop
    select name, stock into v_prod from public.products where id = v_chk.pid;
    if v_prod.stock is not null and v_prod.stock < v_chk.q then
      raise exception 'HYM:STOCK:% is low on stock: only % left.', v_prod.name, v_prod.stock;
    end if;
  end loop;

  -- write the order + items (one transaction: all or nothing) ----------------
  insert into public.orders (user_id, customer_name, customer_email, customer_phone, shipping_address,
                             subtotal, delivery_fee, total, mrp_total)
  values (v_uid, v_name, v_email, v_phone,
          jsonb_build_object('name', v_name, 'house', v_house, 'address', v_addr, 'pin', v_pin,
                             'landmark', v_landmark, 'notes', v_notes),
          v_subtotal, c_delivery, v_subtotal + c_delivery, v_mrp)
  returning id, order_number, created_at into v_order_id, v_number, v_created;
  -- payment_status / fulfilment_status are left at their defaults: awaiting_payment / pending

  insert into public.order_items (order_id, product_id, product_name, unit_price, unit_mrp, quantity, size)
  select v_order_id, l ->> 'pid', l ->> 'name', (l ->> 'price')::int, (l ->> 'mrp')::int, (l ->> 'qty')::int, l ->> 'size'
    from jsonb_array_elements(v_lines) l;

  return jsonb_build_object('order_number', v_number, 'subtotal', v_subtotal, 'delivery_fee', c_delivery,
                            'total', v_subtotal + c_delivery, 'created_at', v_created);
end;
$$;
comment on function public.create_order(jsonb, jsonb, text) is 'hayum-phase-3';

-- ---------------------------------------------------------------------
-- 3. mark_payment_proof_sent
--    The customer tapped "I've paid — send screenshot". This records ONLY that
--    they say they sent proof ('proof_sent'). It never marks an order paid or
--    confirmed: that stays an admin / payment-gateway decision.
-- ---------------------------------------------------------------------
create or replace function public.mark_payment_proof_sent(p_order_number text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'HYM:AUTH:Please log in.';
  end if;
  update public.orders
     set payment_status = 'proof_sent',
         payment_proof_sent_at = coalesce(payment_proof_sent_at, now())
   where order_number = p_order_number
     and user_id = auth.uid()
     and payment_status in ('awaiting_payment', 'proof_sent')
     and fulfilment_status <> 'cancelled';
  if not found then
    raise exception 'HYM:NOT_FOUND:We could not find an order awaiting payment with that number.';
  end if;
end;
$$;
comment on function public.mark_payment_proof_sent(text) is 'hayum-phase-3';

-- ---------------------------------------------------------------------
-- 4. Who may call them: signed-in customers only (not anonymous visitors).
--    Supabase grants EXECUTE to PUBLIC/anon by default, so remove that first.
-- ---------------------------------------------------------------------
revoke all on function public.create_order(jsonb, jsonb, text)  from public, anon, authenticated;
revoke all on function public.mark_payment_proof_sent(text)     from public, anon, authenticated;
grant execute on function public.create_order(jsonb, jsonb, text) to authenticated;
grant execute on function public.mark_payment_proof_sent(text)    to authenticated;

commit;

-- =====================================================================
-- AFTER RUNNING (optional sanity checks):
--   select proname, prosecdef from pg_proc
--    where proname in ('create_order','mark_payment_proof_sent');        -- both prosecdef = true
--   select column_name from information_schema.columns
--    where table_name = 'order_items' and column_name = 'size';          -- 1 row
-- =====================================================================
