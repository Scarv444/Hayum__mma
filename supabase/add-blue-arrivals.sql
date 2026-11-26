-- Adds two more "Arriving Soon" products after the existing MMA Rashguard / MMA Shorts.
-- Safe to re-run. Touches only these two product ids; nothing else is changed.
insert into public.products (id, slug, name, type_label, status, spec_name, spec_value, sort_order) values
  ('new-rashguard-2', 'mma-rashguard-blue-lightning', 'MMA Rashguard — Blue Lightning', 'Rashguard',    'coming_soon', 'Size', 'M', 103),
  ('new-shorts-2',    'mma-shorts-blue-lightning',    'MMA Shorts — Blue Lightning',    'Fight Shorts', 'coming_soon', 'Size', 'M', 104)
on conflict (id) do update set slug = excluded.slug, name = excluded.name, type_label = excluded.type_label, status = excluded.status, sort_order = excluded.sort_order;

delete from public.product_images where product_id in ('new-rashguard-2','new-shorts-2');
insert into public.product_images (product_id, url, alt, position) values
  ('new-rashguard-2', '/Products/web/new-rashguard-2.jpg', 'HAYUM MMA Rashguard, Blue Lightning — front and back', 0),
  ('new-shorts-2',    '/Products/web/new-shorts-2.jpg',    'HAYUM MMA Shorts, Blue Lightning — front and back', 0);
