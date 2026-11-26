-- HAYUM — glove renames, colour variants, two new glove designs, and the Cyborg arrivals.
-- Safe to re-run. Touches only public.products, public.product_images and public.product_sizes rows for the products named below.
-- Run in Supabase → SQL Editor. Run it BEFORE expecting the changes on the live shop (the shop reads these tables).
--
-- PRICES: the new gloves are seeded at the same price as the existing gloves (₹1,999, MRP ₹2,499). Change them in section 3 if different.

begin;

-- 1. colour variants: products of one design share variant_group (the display name) and each has its own color ---------
alter table public.products add column if not exists variant_group text;
alter table public.products add column if not exists color text;
alter table public.products drop constraint if exists variant_needs_color;
alter table public.products add constraint variant_needs_color check ((variant_group is null) = (color is null));

-- 2. renames + colour for the existing gloves (ids stay the same, so carts, likes and orders keep working) ----------
update public.products set name = 'H1 Royal Boxing Gloves — White', slug = 'h1-royal-white',
       variant_group = 'H1 Royal Boxing Gloves', color = 'White', sort_order = 1
 where id = 'white-gloves';
update public.products set name = 'Spidey Boxing Gloves', sort_order = 3 where id = 'spiderman-gloves';
update public.products set sort_order = 6 where id = 'ryan-garcia';
update public.products set sort_order = 7 where id = 'justin-gaethje';
update public.products set sort_order = 8 where id = 'ilia-topuria';

update public.product_images set alt = replace(alt, 'White Boxing Gloves', 'H1 Royal Boxing Gloves — White') where product_id = 'white-gloves';
update public.product_images set alt = replace(alt, 'Spider-Man Boxing Gloves', 'Spidey Boxing Gloves')       where product_id = 'spiderman-gloves';

-- 3. new glove products ---------------------------------------------------------------------------------------------------
insert into public.products (id, slug, name, category_id, type_label, price, mrp, tag, spec_name, spec_value, status, sort_order, variant_group, color) values
  ('h1-royal-black',  'h1-royal-black',  'H1 Royal Boxing Gloves — Black',  'gloves', 'Boxing Gloves', 1999, 2499, null, 'Weight', '12 oz', 'active', 2, 'H1 Royal Boxing Gloves',  'Black'),
  ('h2-knight-white', 'h2-knight-white', 'H2 Knight Boxing Gloves — White', 'gloves', 'Boxing Gloves', 1999, 2499, null, 'Weight', '12 oz', 'active', 4, 'H2 Knight Boxing Gloves', 'White'),
  ('h2-knight-black', 'h2-knight-black', 'H2 Knight Boxing Gloves — Black', 'gloves', 'Boxing Gloves', 1999, 2499, null, 'Weight', '12 oz', 'active', 5, 'H2 Knight Boxing Gloves', 'Black')
on conflict (id) do update set slug = excluded.slug, name = excluded.name, category_id = excluded.category_id, type_label = excluded.type_label,
  spec_name = excluded.spec_name, spec_value = excluded.spec_value, status = excluded.status, sort_order = excluded.sort_order,
  variant_group = excluded.variant_group, color = excluded.color;      -- price/mrp/tag/stock are NOT overwritten on re-run

delete from public.product_images where product_id in ('h1-royal-black', 'h2-knight-white', 'h2-knight-black');
insert into public.product_images (product_id, url, alt, position) values
  ('h1-royal-black',  '/Products/web/h1-royal-black.jpg',  'H1 Royal Boxing Gloves — Black',  0),
  ('h2-knight-white', '/Products/web/h2-knight-white.jpg', 'H2 Knight Boxing Gloves — White', 0),
  ('h2-knight-black', '/Products/web/h2-knight-black.jpg', 'H2 Knight Boxing Gloves — Black', 0);

-- sizes: only if the product_sizes table exists (it comes from phase-2b-product-sizes.sql; without it the shop simply shows no size picker)
do $$
begin
  if to_regclass('public.product_sizes') is not null then
    insert into public.product_sizes (product_id, label, sort_order) values
      ('h1-royal-black', 'One Size 18+', 1), ('h2-knight-white', 'One Size 18+', 1), ('h2-knight-black', 'One Size 18+', 1)
    on conflict (product_id, label) do nothing;
  end if;
end $$;

-- 4. New Arrivals: the Cyborg rashguard + shorts (shown as Arriving Soon, with a Pre-order button) --------------------------
insert into public.products (id, slug, name, type_label, status, spec_name, spec_value, sort_order) values
  ('new-rashguard-3', 'mma-rashguard-cyborg', 'MMA Rashguard — Cyborg', 'Rashguard',    'coming_soon', 'Size', 'M', 105),
  ('new-shorts-3',    'mma-shorts-cyborg',    'MMA Shorts — Cyborg',    'Fight Shorts', 'coming_soon', 'Size', 'M', 106)
on conflict (id) do update set slug = excluded.slug, name = excluded.name, type_label = excluded.type_label, status = excluded.status, sort_order = excluded.sort_order;

delete from public.product_images where product_id in ('new-rashguard-3', 'new-shorts-3');
insert into public.product_images (product_id, url, alt, position) values
  ('new-rashguard-3', '/Products/web/new-rashguard-3.jpg', 'HAYUM MMA Rashguard, Cyborg — front and back', 0),
  ('new-shorts-3',    '/Products/web/new-shorts-3.jpg',    'HAYUM MMA Shorts, Cyborg — front and back', 0);

commit;
