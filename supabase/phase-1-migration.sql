-- =====================================================================
-- HAYUM  ·  Phase 1 migration  ·  FOR REVIEW — NOT YET RUN
-- Adds: profiles, orders, order_items, carts, wishlist_items, analytics_events
-- Does NOT touch: categories, products, product_images.
--
-- How to run (after approval): Supabase Dashboard → SQL Editor → paste → Run.
-- One transaction: if the preflight check or any statement fails, NOTHING is applied.
-- Re-running is safe once the objects below are HAYUM's own (they are marked).
--
-- Out of scope for Phase 1 (planned for Phase 3): order-creation / payment-proof
-- functions, stock management. No payment gateway. Customers have NO write access
-- to `orders` / `order_items` until those functions exist.
--
-- Admin access: a user is an admin when their Auth app_metadata contains
-- {"role": "admin"}. Customers cannot edit app_metadata. See the note at the
-- bottom for how to grant it (a manual step, not in this file).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- PREFLIGHT: stop (and change nothing) if this migration would collide with
-- something that already exists in your database.
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  -- the catalogue we link to must exist, with a text id
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'products'
                   and column_name = 'id' and data_type = 'text') then
    raise exception 'Preflight: public.products(id text) not found - catalogue schema differs from supabase/schema.sql.';
  end if;

  -- a table with one of our names must already be OURS (identified by a column only we create)
  for r in select * from (values
      ('profiles',         'phone'),
      ('orders',           'order_number'),
      ('order_items',      'line_total'),
      ('carts',            'quantity'),
      ('wishlist_items',   'product_id'),
      ('analytics_events', 'anonymous_id')) as t(tbl, marker)
  loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = r.tbl)
       and not exists (select 1 from information_schema.columns
                       where table_schema = 'public' and table_name = r.tbl and column_name = r.marker) then
      raise exception 'Preflight: public.% already exists with a different structure. Not touching it.', r.tbl;
    end if;
  end loop;

  -- a function with one of our names must be ours (we tag ours with a comment)
  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('set_updated_at', 'is_admin', 'generate_order_number', 'handle_new_user')
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') <> 'hayum-phase-1' then
      raise exception 'Preflight: function public.%() already exists and is not from this migration. Not overwriting it.', r.proname;
    end if;
  end loop;

  -- the signup trigger name must be free, or already ours
  if exists (select 1 from pg_trigger t
             where t.tgrelid = 'auth.users'::regclass and t.tgname = 'on_auth_user_created' and not t.tgisinternal
               and t.tgfoid <> coalesce(to_regproc('public.handle_new_user')::oid, 0::oid)) then
    raise exception 'Preflight: trigger on_auth_user_created already exists on auth.users and is not ours. Not dropping it.';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 0. Shared helpers
-- ---------------------------------------------------------------------

-- Keeps "updated_at" fresh on every UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
comment on function public.set_updated_at() is 'hayum-phase-1';

-- True when the signed-in user has app_metadata.role = 'admin'.
-- (app_metadata can only be changed with the service role / dashboard.)
create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;
comment on function public.is_admin() is 'hayum-phase-1';

-- Hard-to-guess, human-friendly order number, e.g. HYM-3F9A07C1B2.
-- 40 random bits; the UNIQUE constraint on orders.order_number is the final guard.
create or replace function public.generate_order_number()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  candidate text;
begin
  loop
    candidate := 'HYM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    exit when not exists (select 1 from public.orders where order_number = candidate);
  end loop;
  return candidate;
end;
$$;
comment on function public.generate_order_number() is 'hayum-phase-1';

-- ---------------------------------------------------------------------
-- 1. profiles  (one row per Supabase Auth user; id = auth user id)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text check (name is null or char_length(name) between 1 and 100),
  phone      text check (phone is null or phone ~ '^\+?[0-9]{7,15}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Signup trigger: fills a profile from the signup metadata.
--   email signup  -> raw_user_meta_data.name        (set in lib/auth.ts)
--   Google signup -> raw_user_meta_data.full_name / name
-- It must NEVER block a signup, so any failure is downgraded to a warning.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name  text;
  v_phone text;
begin
  v_name := nullif(btrim(coalesce(
              new.raw_user_meta_data ->> 'name',
              new.raw_user_meta_data ->> 'full_name',
              split_part(coalesce(new.email, ''), '@', 1))), '');
  v_name := left(v_name, 100);

  v_phone := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'phone', new.phone, '')), '');
  if v_phone is not null and v_phone !~ '^\+?[0-9]{7,15}$' then
    v_phone := null;                       -- ignore malformed numbers instead of failing
  end if;

  insert into public.profiles (id, name, phone)
  values (new.id, v_name, v_phone)
  on conflict (id) do nothing;

  return new;
exception when others then
  raise warning 'handle_new_user failed for %: %', new.id, sqlerrm;
  return new;
end;
$$;
comment on function public.handle_new_user() is 'hayum-phase-1';

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- One-off backfill so EXISTING users get a profile too (skips ones that have it).
insert into public.profiles (id, name)
select u.id,
       left(nullif(btrim(coalesce(u.raw_user_meta_data ->> 'name',
                                  u.raw_user_meta_data ->> 'full_name',
                                  split_part(coalesce(u.email, ''), '@', 1))), ''), 100)
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 2. orders  (money is whole rupees, matching products.price / mrp)
-- ---------------------------------------------------------------------
create table if not exists public.orders (
  id                    uuid primary key default gen_random_uuid(),
  order_number          text not null unique default public.generate_order_number(),
  user_id               uuid references auth.users(id) on delete set null,

  -- snapshots, so the order stays correct even if the profile changes later
  customer_name         text not null,
  customer_email        text,
  customer_phone        text,
  shipping_address      jsonb not null,   -- {name, house, address, pin, landmark, notes}

  subtotal              int  not null check (subtotal >= 0),
  delivery_fee          int  not null check (delivery_fee >= 0),
  total                 int  not null check (total >= 0),
  mrp_total             int  not null check (mrp_total >= 0),
  constraint orders_total_matches check (total = subtotal + delivery_fee),

  payment_method        text not null default 'upi_manual' check (payment_method in ('upi_manual')),
  payment_status        text not null default 'awaiting_payment'
                        check (payment_status in ('awaiting_payment','proof_sent','paid','failed','refunded')),
  fulfilment_status     text not null default 'pending'
                        check (fulfilment_status in ('pending','confirmed','packed','shipped','out_for_delivery','delivered','cancelled')),
  payment_proof_sent_at timestamptz,
  paid_at               timestamptz,

  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists orders_user_created_idx on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx       on public.orders (payment_status, fulfilment_status);

drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 3. order_items  (price/name snapshots; product link kept if product exists)
-- ---------------------------------------------------------------------
create table if not exists public.order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders(id) on delete cascade,
  product_id   text references public.products(id) on delete set null,
  product_name text not null,
  unit_price   int  not null check (unit_price >= 0),
  unit_mrp     int  not null check (unit_mrp >= 0),
  quantity     int  not null check (quantity between 1 and 10),
  line_total   int  generated always as (unit_price * quantity) stored,
  created_at   timestamptz not null default now()
);
create index if not exists order_items_order_idx   on public.order_items (order_id);
create index if not exists order_items_product_idx on public.order_items (product_id);

-- ---------------------------------------------------------------------
-- 4. carts  (one row per user + product; quantity holds multiples)
-- ---------------------------------------------------------------------
create table if not exists public.carts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  product_id text not null references public.products(id) on delete cascade,
  quantity   int  not null default 1 check (quantity between 1 and 10),   -- same cap as lib/store.ts
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, product_id)
);
create index if not exists carts_user_idx on public.carts (user_id);

drop trigger if exists carts_set_updated_at on public.carts;
create trigger carts_set_updated_at before update on public.carts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 5. wishlist_items  (no duplicates per user + product)
-- ---------------------------------------------------------------------
create table if not exists public.wishlist_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  product_id text not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);
create index if not exists wishlist_user_idx on public.wishlist_items (user_id);

-- ---------------------------------------------------------------------
-- 6. analytics_events  (anonymous or logged-in; insert-only for clients)
-- ---------------------------------------------------------------------
create table if not exists public.analytics_events (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  event_name   text not null check (event_name ~ '^[a-z][a-z0-9_]{1,49}$'),
  anonymous_id text not null check (char_length(anonymous_id) between 8 and 64),
  session_id   text check (session_id is null or char_length(session_id) between 8 and 64),
  user_id      uuid default auth.uid() references auth.users(id) on delete set null,
  page_path    text check (page_path is null or (char_length(page_path) <= 300 and page_path !~ '[?#]')),  -- path only: no query strings/tokens
  product_id   text check (product_id is null or char_length(product_id) <= 100),   -- deliberately no FK: never lose an event
  referrer     text check (referrer is null or char_length(referrer) <= 500),
  utm_source   text check (utm_source   is null or char_length(utm_source)   <= 100),
  utm_medium   text check (utm_medium   is null or char_length(utm_medium)   <= 100),
  utm_campaign text check (utm_campaign is null or char_length(utm_campaign) <= 100),
  utm_term     text check (utm_term     is null or char_length(utm_term)     <= 100),
  utm_content  text check (utm_content  is null or char_length(utm_content)  <= 100),
  properties   jsonb not null default '{}'::jsonb check (pg_column_size(properties) <= 2048)
);
create index if not exists analytics_time_idx    on public.analytics_events (occurred_at desc);
create index if not exists analytics_event_idx   on public.analytics_events (event_name, occurred_at desc);
create index if not exists analytics_product_idx on public.analytics_events (product_id) where product_id is not null;
create index if not exists analytics_anon_idx    on public.analytics_events (anonymous_id);
create index if not exists analytics_user_idx    on public.analytics_events (user_id) where user_id is not null;

-- ---------------------------------------------------------------------
-- 7. Table privileges  (least privilege; RLS below narrows rows further)
--    Supabase grants broad default privileges, so reset them first.
-- ---------------------------------------------------------------------
revoke all on public.profiles, public.orders, public.order_items, public.carts,
              public.wishlist_items, public.analytics_events from anon, authenticated;

grant select                         on public.profiles         to authenticated;
grant update (name, phone)           on public.profiles         to authenticated;

grant select                         on public.orders           to authenticated;
grant update (payment_status, fulfilment_status, paid_at)
                                     on public.orders           to authenticated;  -- rows limited to admins by policy

grant select                         on public.order_items      to authenticated;

grant select, insert, update, delete on public.carts            to authenticated;
grant select, insert, delete         on public.wishlist_items   to authenticated;

grant insert (event_name, anonymous_id, session_id, user_id, page_path, product_id,
              referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, properties)
                                     on public.analytics_events to anon, authenticated;
grant select                         on public.analytics_events to authenticated;  -- rows limited to admins by policy

-- ---------------------------------------------------------------------
-- 8. Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles         enable row level security;
alter table public.orders           enable row level security;
alter table public.order_items      enable row level security;
alter table public.carts            enable row level security;
alter table public.wishlist_items   enable row level security;
alter table public.analytics_events enable row level security;

-- profiles
drop policy if exists "profiles: read own"   on public.profiles;
drop policy if exists "profiles: update own" on public.profiles;
drop policy if exists "profiles: admin read" on public.profiles;
create policy "profiles: read own"   on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: update own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "profiles: admin read" on public.profiles for select to authenticated using ((select public.is_admin()));

-- orders: customers read their own; only admins may update (status fields).
-- No INSERT policy on purpose: customers cannot create orders directly. Phase 3 adds a
-- server-side function that does it safely (prices re-read from `products`).
drop policy if exists "orders: read own"     on public.orders;
drop policy if exists "orders: admin read"   on public.orders;
drop policy if exists "orders: admin update" on public.orders;
create policy "orders: read own"     on public.orders for select to authenticated using ((select auth.uid()) = user_id);
create policy "orders: admin read"   on public.orders for select to authenticated using ((select public.is_admin()));
create policy "orders: admin update" on public.orders for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- order_items: read-only, only for orders you own (or admin)
drop policy if exists "order_items: read own"   on public.order_items;
drop policy if exists "order_items: admin read" on public.order_items;
create policy "order_items: read own" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy "order_items: admin read" on public.order_items for select to authenticated using ((select public.is_admin()));

-- carts: full control of your own rows
drop policy if exists "carts: read own"   on public.carts;
drop policy if exists "carts: insert own" on public.carts;
drop policy if exists "carts: update own" on public.carts;
drop policy if exists "carts: delete own" on public.carts;
create policy "carts: read own"   on public.carts for select to authenticated using ((select auth.uid()) = user_id);
create policy "carts: insert own" on public.carts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "carts: update own" on public.carts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "carts: delete own" on public.carts for delete to authenticated using ((select auth.uid()) = user_id);

-- wishlist_items
drop policy if exists "wishlist: read own"   on public.wishlist_items;
drop policy if exists "wishlist: insert own" on public.wishlist_items;
drop policy if exists "wishlist: delete own" on public.wishlist_items;
create policy "wishlist: read own"   on public.wishlist_items for select to authenticated using ((select auth.uid()) = user_id);
create policy "wishlist: insert own" on public.wishlist_items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "wishlist: delete own" on public.wishlist_items for delete to authenticated using ((select auth.uid()) = user_id);

-- analytics_events: anyone may insert (anonymous, or attributed only to themselves); only admins may read
drop policy if exists "analytics: insert"     on public.analytics_events;
drop policy if exists "analytics: admin read" on public.analytics_events;
create policy "analytics: insert" on public.analytics_events for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));
create policy "analytics: admin read" on public.analytics_events for select to authenticated
  using ((select public.is_admin()));

commit;

-- =====================================================================
-- MANUAL STEPS AFTER RUNNING (not part of this transaction)
--
-- A) Make yourself an admin (replace the email; run once in SQL Editor):
--      update auth.users
--         set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'
--       where email = 'you@example.com';
--    Then log out and back in so your session token picks up the role.
--
-- B) Optional sanity checks:
--      select count(*) from public.profiles;           -- should equal count of auth.users
--      select tablename, rowsecurity from pg_tables
--       where schemaname = 'public';                    -- new tables all show true
-- =====================================================================
