-- =====================================================================
-- HAYUM  ·  Phase 4  ·  Stock per SIZE  ·  FOR REVIEW — NOT YET RUN
--
-- WHAT THIS DOES (plain English)
--   Each size of a product (S, M, L ...) already has its own stock number in product_sizes.stock, and the shop and
--   checkout already respect it. What was missing is a safe way to EDIT it. This adds ONE function:
--       admin_set_size_stock(product id, size label, new quantity)
--     * admins only (checked inside the database with is_admin()),
--     * sets the EXACT number (not +/-); 0 is allowed; negative, decimal, empty or huge numbers are refused,
--     * writes a line in the existing stock_changes history, as  "<Product> — <size>"  (so NO new table or column).
--
-- WHAT THIS DOES NOT DO
--   * No new tables or columns, no policy or grant changes on any table, nothing about orders or payments.
--   * Existing sizes keep their numbers (null = "not tracked").
--
-- Requires phase-4-stock.sql to have been run (it created stock_changes). Checked below.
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
  if to_regclass('public.product_sizes') is null then
    raise exception 'Preflight: public.product_sizes not found. Run phase-2b-product-sizes.sql first.';
  end if;
  if to_regclass('public.stock_changes') is null or to_regprocedure('public.admin_set_stock(text,numeric)') is null then
    raise exception 'Preflight: phase-4-stock.sql has not been run yet.';
  end if;
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'Preflight: public.is_admin() not found. Run phase-1-migration.sql first.';
  end if;
  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'admin_set_size_stock'
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') <> 'hayum-phase-4-size-stock' then
      raise exception 'Preflight: function public.admin_set_size_stock() already exists and is not from HAYUM. Not overwriting it.';
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- admin_set_size_stock
-- ---------------------------------------------------------------------
create or replace function public.admin_set_size_stock(p_product_id text, p_label text, p_quantity numeric)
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

  -- lock the size row (and read the product's name for the history line)
  select p.name, s.stock into v_name, v_old
    from public.product_sizes s join public.products p on p.id = s.product_id
   where s.product_id = p_product_id and s.label = p_label
     for update of s;
  if not found then raise exception 'HYM:NOT_FOUND:That size was not found.'; end if;

  update public.product_sizes set stock = v_new where product_id = p_product_id and label = p_label;
  insert into public.stock_changes (product_id, product_name, old_stock, new_stock, actor_id)
  values (p_product_id, left(v_name || ' — ' || p_label, 200), v_old, v_new, v_uid);

  return jsonb_build_object('product_id', p_product_id, 'size', p_label, 'stock', v_new);
end;
$$;
comment on function public.admin_set_size_stock(text, text, numeric) is 'hayum-phase-4-size-stock';

revoke all on function public.admin_set_size_stock(text, text, numeric) from public, anon, authenticated;
grant execute on function public.admin_set_size_stock(text, text, numeric) to authenticated;

commit;

-- =====================================================================
-- AFTER RUNNING (optional sanity checks):
--   select proname, prosecdef from pg_proc where proname = 'admin_set_size_stock';                       -- 1 row, prosecdef = true
--   select has_function_privilege('anon', 'public.admin_set_size_stock(text,text,numeric)', 'EXECUTE');  -- false
-- =====================================================================
