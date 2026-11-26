-- HAYUM — product sizes
-- Adds: public.product_sizes (the sizes/weights each product is sold in) and carts.size (which one a shopper picked).
-- Safe to re-run. Does NOT touch categories, products, product_images or any other table's data.
-- RUN THIS BEFORE deploying the code that uses sizes (the site reads/writes these columns).
--
-- Edit the seed rows in section 3 to match what you actually sell: they are only sensible defaults.

begin;

-- 1. sizes per product -------------------------------------------------------------------
create table if not exists public.product_sizes (
  product_id text not null references public.products(id) on delete cascade,
  label      text not null check (char_length(label) between 1 and 20),   -- 'M', 'XL', '12 oz'
  stock      int  check (stock is null or stock >= 0),                    -- null = not tracked, 0 = sold out
  sort_order int  not null default 0,
  primary key (product_id, label)
);

alter table public.product_sizes enable row level security;
revoke all on public.product_sizes from anon, authenticated;
grant select on public.product_sizes to anon, authenticated;
grant insert, update, delete on public.product_sizes to authenticated;      -- still limited to admins by the policies below

drop policy if exists "sizes: public read"  on public.product_sizes;
drop policy if exists "sizes: admin write"  on public.product_sizes;
create policy "sizes: public read" on public.product_sizes for select using (
  exists (select 1 from public.products p where p.id = product_id and p.status in ('active', 'coming_soon')));
create policy "sizes: admin write" on public.product_sizes for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 2. the chosen size lives on the cart line; one line per user + product + size -------------
alter table public.carts add column if not exists size text not null default '' check (char_length(size) <= 20);
alter table public.carts drop constraint if exists carts_user_id_product_id_key;     -- the old (user, product) rule
alter table public.carts drop constraint if exists carts_user_product_size_key;
alter table public.carts add constraint carts_user_product_size_key unique (user_id, product_id, size);

-- 3. starting sizes (edit freely; re-running never overwrites rows you changed) --------------
insert into public.product_sizes (product_id, label, sort_order)
select p.id, v.label, v.ord
from public.products p
join (values
  ('tees', 'S - Small', 1), ('tees', 'M - Medium', 2), ('tees', 'L - Large', 3),
  ('gloves', 'One Size 18+', 1)
) as v(category_id, label, ord) on v.category_id = p.category_id
on conflict (product_id, label) do nothing;

commit;
