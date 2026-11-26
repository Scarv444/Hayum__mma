-- HAYUM — add the RMX Jersey (shown under T-Shirts, sizes S / M / L, 2 photos: front and back).
-- Safe to re-run. Touches only the rows for the product id 'rmx-jersey' in products, product_images and product_sizes.
-- Run in Supabase -> SQL Editor. The product appears on the shop as soon as this is run (status 'active').
--
-- PRICE: selling price Rs 899, MRP Rs 1,100 (about 18% off). Re-running does NOT overwrite price, MRP or stock,
--        so changing them later is safe. To change the price: update public.products set price = ..., mrp = ... where id = 'rmx-jersey';
-- STOCK: left empty = "not tracked", so customers can order any quantity. Set the real number on the admin Stock page
--        (/admin/stock) when you are ready; 0 = Out of Stock, 1-5 = Low Stock, 6 or more = In Stock.

begin;

do $$
begin
  if to_regclass('public.products') is null or to_regclass('public.product_images') is null then
    raise exception 'Preflight: the catalogue tables were not found. Run supabase/schema.sql first.';
  end if;
  if not exists (select 1 from public.categories where id = 'tees') then
    raise exception 'Preflight: the T-Shirts category (id tees) was not found.';
  end if;
end $$;

-- 1. the product -----------------------------------------------------------------------------------------------------------
insert into public.products (id, slug, name, description, category_id, type_label, price, mrp, tag, spec_name, spec_value, status, sort_order)
values ('rmx-jersey', 'rmx-jersey', 'RMX Jersey',
        'RMX Fight Team jersey in a black and red dragon-scale design. The RMX dragon logo is on the front and RMX Fight Team is printed across the back.',
        'tees', 'Jersey', 899, 1100, null, 'Size', 'M', 'active', 9)
on conflict (id) do update set
  slug = excluded.slug, name = excluded.name, description = excluded.description, category_id = excluded.category_id,
  type_label = excluded.type_label, spec_name = excluded.spec_name, spec_value = excluded.spec_value,
  status = excluded.status, sort_order = excluded.sort_order;          -- price / mrp / tag / stock are NOT overwritten on re-run

-- 2. photos: front first, then back (replaced on re-run so they never duplicate) ----------------------------------------
delete from public.product_images where product_id = 'rmx-jersey';
insert into public.product_images (product_id, url, alt, position) values
  ('rmx-jersey', '/Products/web/rmx-jersey.jpg',   'RMX Jersey, front: black and red dragon-scale design with the RMX dragon logo', 0),
  ('rmx-jersey', '/Products/web/rmx-jersey-2.jpg', 'RMX Jersey, back: RMX Fight Team lettering',                                    1);

-- 3. sizes (same labels as the graphic tees); only if the sizes table exists -------------------------------------------
do $$
begin
  if to_regclass('public.product_sizes') is not null then
    insert into public.product_sizes (product_id, label, sort_order) values
      ('rmx-jersey', 'S - Small', 1), ('rmx-jersey', 'M - Medium', 2), ('rmx-jersey', 'L - Large', 3)
    on conflict (product_id, label) do nothing;
  end if;
end $$;

commit;

-- AFTER RUNNING (optional check): should return 1 row, 2 images and 3 sizes
--   select id, name, price, mrp, status from public.products where id = 'rmx-jersey';
--   select count(*) from public.product_images where product_id = 'rmx-jersey';
--   select label from public.product_sizes where product_id = 'rmx-jersey' order by sort_order;
