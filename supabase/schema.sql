-- HAYUM product catalogue. Paste into Supabase → SQL Editor → Run.
-- Safe to re-run: tables use IF NOT EXISTS and the seed uses ON CONFLICT.

create table if not exists public.categories (
  id          text primary key,
  name        text not null,
  sort_order  int  not null default 0
);

create table if not exists public.products (
  id           text primary key,                 -- keeps the ids used by existing carts/likes/orders
  slug         text not null unique,             -- used in /product/[slug]
  name         text not null,
  description  text,
  category_id  text references public.categories(id),
  type_label   text not null,                    -- small label on cards, e.g. 'Boxing Gloves'
  price        int,                              -- whole rupees
  mrp          int,
  tag          text,                             -- e.g. 'BEST SELLER'
  spec_name    text not null default 'Size',     -- 'Size' or 'Weight'
  spec_value   text not null default 'M',        -- 'M' or '12 oz'
  stock        int,                              -- null = not tracked, 0 = sold out
  status       text not null default 'active' check (status in ('active', 'draft', 'coming_soon')),
  sort_order   int  not null default 0,
  created_at   timestamptz not null default now(),
  constraint active_needs_price check (status <> 'active' or (price is not null and mrp is not null and price >= 0 and mrp >= price))
);

create table if not exists public.product_images (
  id          uuid primary key default gen_random_uuid(),
  product_id  text not null references public.products(id) on delete cascade,
  url         text not null,                     -- site path now; can become a Supabase Storage URL later
  alt         text,
  position    int  not null default 0
);
create index if not exists product_images_product_idx on public.product_images(product_id, position);

-- Row level security: anyone can read the storefront catalogue, nobody can write with the public key.
alter table public.categories     enable row level security;
alter table public.products       enable row level security;
alter table public.product_images enable row level security;

drop policy if exists "public read categories" on public.categories;
create policy "public read categories" on public.categories for select using (true);

drop policy if exists "public read products" on public.products;
create policy "public read products" on public.products for select using (status in ('active', 'coming_soon'));

drop policy if exists "public read product images" on public.product_images;
create policy "public read product images" on public.product_images for select
  using (exists (select 1 from public.products p where p.id = product_id and p.status in ('active', 'coming_soon')));

-- ---------- seed data (matches the current storefront) ----------
insert into public.categories (id, name, sort_order) values
  ('gloves', 'Gloves', 1),
  ('tees',   'T-Shirts', 2)
on conflict (id) do update set name = excluded.name, sort_order = excluded.sort_order;

insert into public.products (id, slug, name, category_id, type_label, price, mrp, tag, spec_name, spec_value, status, sort_order) values
  ('white-gloves',     'white-gloves',     'White Boxing Gloves',        'gloves', 'Boxing Gloves', 1999, 2499, 'BEST SELLER', 'Weight', '12 oz', 'active', 1),
  ('spiderman-gloves', 'spiderman-gloves', 'Spider-Man Boxing Gloves',   'gloves', 'Boxing Gloves', 1999, 2499, 'BEST SELLER', 'Weight', '12 oz', 'active', 2),
  ('ryan-garcia',      'ryan-garcia',      'Ryan Garcia Graphic Tee',    'tees',   'Graphic Tee',    799,  999, null,          'Size',   'M',     'active', 3),
  ('justin-gaethje',   'justin-gaethje',   'Justin Gaethje Graphic Tee', 'tees',   'Graphic Tee',    799,  999, null,          'Size',   'M',     'active', 4),
  ('ilia-topuria',     'ilia-topuria',     'Ilia Topuria Graphic Tee',   'tees',   'Graphic Tee',    799,  999, null,          'Size',   'M',     'active', 5)
on conflict (id) do update set
  slug = excluded.slug, name = excluded.name, category_id = excluded.category_id, type_label = excluded.type_label,
  price = excluded.price, mrp = excluded.mrp, tag = excluded.tag, spec_name = excluded.spec_name,
  spec_value = excluded.spec_value, status = excluded.status, sort_order = excluded.sort_order;

-- "New Arrivals": shown as Arriving Soon, no price, not purchasable
insert into public.products (id, slug, name, type_label, status, spec_name, spec_value, sort_order) values
  ('new-rashguard', 'mma-rashguard', 'MMA Rashguard', 'Rashguard',    'coming_soon', 'Size', 'M', 101),
  ('new-shorts',    'mma-shorts',    'MMA Shorts',    'Fight Shorts', 'coming_soon', 'Size', 'M', 102),
  ('new-rashguard-2', 'mma-rashguard-blue-lightning', 'MMA Rashguard — Blue Lightning', 'Rashguard',    'coming_soon', 'Size', 'M', 103),
  ('new-shorts-2',    'mma-shorts-blue-lightning',    'MMA Shorts — Blue Lightning',    'Fight Shorts', 'coming_soon', 'Size', 'M', 104)
on conflict (id) do update set slug = excluded.slug, name = excluded.name, type_label = excluded.type_label, status = excluded.status;

-- images (replace so re-running never duplicates)
delete from public.product_images where product_id in
  ('white-gloves','spiderman-gloves','ryan-garcia','justin-gaethje','ilia-topuria','new-rashguard','new-shorts','new-rashguard-2','new-shorts-2');
insert into public.product_images (product_id, url, alt, position) values
  ('white-gloves',     '/Products/web/white-gloves.jpg',       'White Boxing Gloves', 0),
  ('spiderman-gloves', '/Products/web/spiderman-gloves.jpg',   'Spider-Man Boxing Gloves', 0),
  ('ryan-garcia',      '/Products/web/ryan-garcia-tee.jpg',    'Ryan Garcia Graphic Tee', 0),
  ('justin-gaethje',   '/Products/web/justin-gaethje-tee.jpg', 'Justin Gaethje Graphic Tee', 0),
  ('ilia-topuria',     '/Products/web/ilia-topuria-tee.jpg',   'Ilia Topuria Graphic Tee', 0),
  ('new-rashguard',    '/Products/web/new-rashguard.jpg',      'HAYUM MMA Rashguard — front and back', 0),
  ('new-shorts',       '/Products/web/new-shorts.jpg',         'HAYUM MMA Shorts — left and right side views', 0),
  ('new-rashguard-2',  '/Products/web/new-rashguard-2.jpg',    'HAYUM MMA Rashguard, Blue Lightning — front and back', 0),
  ('new-shorts-2',     '/Products/web/new-shorts-2.jpg',       'HAYUM MMA Shorts, Blue Lightning — front and back', 0);
