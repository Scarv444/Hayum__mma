-- =====================================================================
-- HAYUM  ·  Phase 4  ·  Manual stock management  ·  FOR REVIEW — NOT YET RUN
--
-- WHAT THIS DOES (plain English)
--   * The products table ALREADY has a "stock" column (a whole number; empty = "not tracked"). We reuse it.
--     Nothing new is stored for the status: In Stock / Low Stock / Out of Stock is worked out from the number
--     by the website (0 = Out, 1-5 = Low, 6+ = In), so the two can never disagree.
--   * Adds ONE way to change stock: admin_set_stock(product id, new quantity).
--       - admins only (checked inside the database with the existing is_admin()),
--       - sets the EXACT number you give (3 -> 20 means 20, not 23),
--       - 0 is allowed; negative, decimal, empty or absurdly large numbers are refused.
--   * Adds a small history table (stock_changes): who changed which product from what to what, and when.
--     Only admins can read it; nobody can edit it from the website.
--   * Closes the back door: removes any direct INSERT / UPDATE / DELETE on products from the website's
--     public and signed-in roles. After this, stock can only change through admin_set_stock().
--   * Adds a safety rule: stock can never be negative (applies to every future change; existing rows are not re-checked).
--
-- WHAT THIS DOES NOT DO
--   * No automatic deduction when an order is placed or paid (a later phase). create_order() already REFUSES an
--     order for more than the current stock, and that is unchanged.
--   * Does not touch prices, images, orders, payments, carts, sizes or any other policy.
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
  if to_regclass('public.products') is null then
    raise exception 'Preflight: public.products not found.';
  end if;
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'Preflight: public.is_admin() not found. Run phase-1-migration.sql first.';
  end if;
  if to_regprocedure('public.create_order(jsonb,jsonb,text)') is null then
    raise exception 'Preflight: Phase 3 not found. Run phase-3-orders.sql first.';
  end if;
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'stock_changes')
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'stock_changes' and column_name = 'new_stock') then
    raise exception 'Preflight: public.stock_changes already exists with a different structure. Not touching it.';
  end if;
  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'admin_set_stock'
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') <> 'hayum-phase-4-stock' then
      raise exception 'Preflight: function public.admin_set_stock() already exists and is not from HAYUM. Not overwriting it.';
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 1. Stock can never be negative. NOT VALID = applies to every new/changed row without re-checking old ones,
--    so this can never fail on existing data.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_stock_nonneg' and conrelid = 'public.products'::regclass) then
    alter table public.products add constraint products_stock_nonneg check (stock is null or stock >= 0) not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. stock_changes: history of manual stock edits. Written only by admin_set_stock(); read only by admins.
-- ---------------------------------------------------------------------
create table if not exists public.stock_changes (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  product_id    text not null,                                          -- plain text on purpose: history survives a deleted product
  product_name  text not null,
  old_stock     int,                                                    -- null = was "not tracked"
  new_stock     int  not null check (new_stock >= 0),
  actor_id      uuid references auth.users(id) on delete set null
);
create index if not exists stock_changes_product_idx on public.stock_changes (product_id, created_at desc);

revoke all on public.stock_changes from anon, authenticated;
grant select on public.stock_changes to authenticated;
alter table public.stock_changes enable row level security;
drop policy if exists "stock_changes: admin read" on public.stock_changes;
create policy "stock_changes: admin read" on public.stock_changes for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- 3. Close the back door: the website's roles can read products but never write them.
--    (Catalogue edits made in the Supabase dashboard / SQL Editor are unaffected.)
-- ---------------------------------------------------------------------
revoke insert, update, delete, truncate on public.products from anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. admin_set_stock: set a product's stock to an exact quantity.
--    p_quantity is numeric only so a decimal like 2.5 gives a clear error instead of being silently rounded.
-- ---------------------------------------------------------------------
create or replace function public.admin_set_stock(p_product_id text, p_quantity numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max constant int := 100000;
  v_uid  uuid := auth.uid();
  v_name text;
  v_old  int;
  v_new  int;
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if not public.is_admin() then raise exception 'HYM:FORBIDDEN:Admin access only.'; end if;

  if p_quantity is null then raise exception 'HYM:INVALID:Enter a stock quantity.'; end if;
  if p_quantity <> trunc(p_quantity) then raise exception 'HYM:INVALID:Stock must be a whole number (no decimals).'; end if;
  if p_quantity < 0 then raise exception 'HYM:INVALID:Stock cannot be negative.'; end if;
  if p_quantity > c_max then raise exception 'HYM:INVALID:Stock cannot be more than %.', c_max; end if;
  v_new := p_quantity::int;

  select name, stock into v_name, v_old from public.products where id = p_product_id for update;
  if not found then raise exception 'HYM:NOT_FOUND:Product not found.'; end if;

  update public.products set stock = v_new where id = p_product_id;
  insert into public.stock_changes (product_id, product_name, old_stock, new_stock, actor_id)
  values (p_product_id, v_name, v_old, v_new, v_uid);

  return jsonb_build_object('product_id', p_product_id, 'stock', v_new);
end;
$$;
comment on function public.admin_set_stock(text, numeric) is 'hayum-phase-4-stock';

-- Supabase gives EXECUTE to everyone by default: remove that, then allow signed-in users to CALL it.
-- Non-admins who call it are refused inside the function (FORBIDDEN above).
revoke all on function public.admin_set_stock(text, numeric) from public, anon, authenticated;
grant execute on function public.admin_set_stock(text, numeric) to authenticated;

commit;

-- =====================================================================
-- AFTER RUNNING (optional sanity checks):
--   select proname, prosecdef from pg_proc where proname = 'admin_set_stock';              -- 1 row, prosecdef = true
--   select has_table_privilege('authenticated', 'public.products', 'UPDATE');              -- false
--   select has_table_privilege('anon',          'public.products', 'UPDATE');              -- false
--   select conname from pg_constraint where conname = 'products_stock_nonneg';             -- 1 row
-- =====================================================================
