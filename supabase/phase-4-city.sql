-- =====================================================================
-- HAYUM  ·  Phase 4  ·  Add "City" to the delivery address  ·  FOR REVIEW — NOT YET RUN
--
-- WHAT THIS DOES (plain English)
--   Checkout gets a separate City field (before Address). The database must know about it too, so this
--   replaces two existing functions with copies that ALSO read, check and store the city:
--     1. create_order()          -> the order's own address copy (orders.shipping_address) now includes "city".
--                                   A city is REQUIRED (2-100 characters) for every new order.
--     2. save_default_address()  -> the saved default address now includes "city".
--   Everything else in both functions is identical to before (create_order is copied unchanged from
--   phase-3-orders.sql except for the four city lines marked "-- CITY").
--
-- WHAT THIS DOES NOT DO
--   * No table, column, policy or grant changes. Old orders and old saved addresses (which have no city)
--     stay exactly as they are; the website simply shows them without a city.
--   * Stock, payment and admin rules are untouched.
--
-- RUN THIS BEFORE (or at the same time as) using the new website code. If the new code runs against the old
-- create_order(), the city would be silently ignored.
-- NOTE: re-running phase-3-orders.sql after this would stop with a clear "not ours" message (on purpose) instead
-- of bringing back the old city-less create_order().
--
-- How to run (after review): Supabase Dashboard -> SQL Editor -> paste -> Run.
-- One transaction: if anything fails, nothing is applied. Safe to re-run.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- PREFLIGHT: only replace functions that are HAYUM's (the earlier version, or this one).
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  if to_regprocedure('public.create_order(jsonb,jsonb,text)') is null then
    raise exception 'Preflight: create_order() not found. Run phase-3-orders.sql first.';
  end if;
  if to_regprocedure('public.save_default_address(jsonb,text)') is null then
    raise exception 'Preflight: save_default_address() not found. Run phase-4-default-address.sql first.';
  end if;
  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('create_order', 'save_default_address')
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') not in ('hayum-phase-3', 'hayum-phase-4-address', 'hayum-phase-4-city') then
      raise exception 'Preflight: function public.%() is not from HAYUM. Not overwriting it.', r.proname;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 1. create_order (same as Phase 3 + the four "city" lines)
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
  v_name    text; v_house text; v_city text /* CITY */; v_addr text; v_pin text; v_landmark text; v_notes text;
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
  v_city     := btrim(coalesce(p_address ->> 'city', ''));         -- CITY
  v_addr     := btrim(coalesce(p_address ->> 'address', ''));
  v_pin      := btrim(coalesce(p_address ->> 'pin', ''));
  v_landmark := btrim(coalesce(p_address ->> 'landmark', ''));
  v_notes    := btrim(coalesce(p_address ->> 'notes', ''));
  if char_length(v_name) not between 2 and 100       then raise exception 'HYM:ADDRESS:Please enter your full name.'; end if;
  if char_length(v_house) not between 1 and 50       then raise exception 'HYM:ADDRESS:Please enter your house number.'; end if;
  if char_length(v_city) not between 2 and 100       then raise exception 'HYM:ADDRESS:Please enter your city.'; end if;   -- CITY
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
          jsonb_build_object('name', v_name, 'house', v_house, 'city', v_city /* CITY */, 'address', v_addr, 'pin', v_pin,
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
comment on function public.create_order(jsonb, jsonb, text) is 'hayum-phase-4-city';

-- ---------------------------------------------------------------------
-- 2. save_default_address (same as before + city)
-- ---------------------------------------------------------------------
create or replace function public.save_default_address(p_address jsonb, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_name     text;
  v_house    text;
  v_city     text;
  v_addr     text;
  v_pin      text;
  v_landmark text;
  v_phone    text;
begin
  if v_uid is null then
    raise exception 'HYM:AUTH:Please log in.';
  end if;
  if p_address is null or jsonb_typeof(p_address) <> 'object' then
    raise exception 'HYM:ADDRESS:Please enter your delivery details.';
  end if;

  v_name     := btrim(coalesce(p_address ->> 'name', ''));
  v_house    := btrim(coalesce(p_address ->> 'house', ''));
  v_city     := btrim(coalesce(p_address ->> 'city', ''));       -- CITY
  v_addr     := btrim(coalesce(p_address ->> 'address', ''));
  v_pin      := btrim(coalesce(p_address ->> 'pin', ''));
  v_landmark := btrim(coalesce(p_address ->> 'landmark', ''));
  if char_length(v_name) not between 2 and 100     then raise exception 'HYM:ADDRESS:Please enter your full name.'; end if;
  if char_length(v_house) not between 1 and 50     then raise exception 'HYM:ADDRESS:Please enter your house number.'; end if;
  if char_length(v_city) not between 2 and 100     then raise exception 'HYM:ADDRESS:Please enter your city.'; end if;   -- CITY
  if char_length(v_addr) not between 5 and 300     then raise exception 'HYM:ADDRESS:Please enter your address.'; end if;
  if v_pin !~ '^[0-9]{6}$'                         then raise exception 'HYM:ADDRESS:Enter a valid 6-digit area code.'; end if;
  if char_length(v_landmark) not between 2 and 100 then raise exception 'HYM:ADDRESS:Please enter a nearby landmark.'; end if;

  v_phone := regexp_replace(coalesce(p_phone, ''), '[\s\-]', '', 'g');
  if v_phone !~ '^\+?[0-9]{10,15}$' then
    raise exception 'HYM:PHONE:Please enter a valid phone number.';
  end if;

  -- Writes ONLY the signed-in customer's own profile.
  insert into public.profiles (id, default_address)
  values (v_uid, jsonb_build_object('name', v_name, 'phone', v_phone, 'house', v_house, 'city', v_city,
                                    'address', v_addr, 'landmark', v_landmark, 'pin', v_pin))
  on conflict (id) do update set default_address = excluded.default_address;
end;
$$;
comment on function public.save_default_address(jsonb, text) is 'hayum-phase-4-city';

-- Same access as before (re-asserted; CREATE OR REPLACE keeps existing grants anyway).
revoke all on function public.create_order(jsonb, jsonb, text)   from public, anon, authenticated;
revoke all on function public.save_default_address(jsonb, text)  from public, anon, authenticated;
grant execute on function public.create_order(jsonb, jsonb, text)  to authenticated;
grant execute on function public.save_default_address(jsonb, text) to authenticated;

commit;

-- =====================================================================
-- AFTER RUNNING (optional sanity checks):
--   select proname, obj_description(oid, 'pg_proc') as tag, prosecdef from pg_proc
--    where proname in ('create_order', 'save_default_address');          -- 2 rows, tag hayum-phase-4-city, prosecdef = true
--   select has_function_privilege('anon', 'public.create_order(jsonb,jsonb,text)', 'EXECUTE');   -- false
-- =====================================================================
