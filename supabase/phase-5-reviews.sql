-- =====================================================================
-- HAYUM  ·  Phase 5  ·  Product reviews with photos and videos  ·  FOR REVIEW — NOT YET RUN
--
-- WHAT THIS DOES (plain English)
--   * reviews: one review per customer per product: a 1-5 star rating, a short text of AT MOST 50 WORDS, and the
--     name shown on the site (first name + last initial, e.g. "Asha R."). Every review starts as PENDING and is only
--     shown to the public after an admin approves it.
--   * review_media: the photos and videos attached to a review (up to 4 photos and 1 video).
--   * A storage bucket "review-media" for the uploaded files (images up to 25 MB, videos up to 25 MB; only
--     JPEG/PNG/WebP and MP4/WebM/MOV are accepted). Only customers who have a paid order can upload, and only into
--     their own folder.
--   * Four secure functions:
--       review_status(product)                       tells the signed-in customer if they may review it
--       submit_review(product, rating, text, media)  saves a review (pending). Customers must have RECEIVED the product
--                                                    (an order with this product that is Paid AND Delivered). Max 50 words.
--       delete_my_review(review id)                  a customer removes their own review
--       admin_moderate_review(review id, decision)   admin: approve / reject
--
-- WHAT THIS DOES NOT DO
--   * No changes to orders, payments, products, stock or any existing policy. Nobody can write to reviews directly
--     from the website: only through the functions above.
--
-- Safe to run BEFORE or AFTER deploying the website code: without it, product pages simply show no reviews.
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
  if to_regclass('public.products') is null or to_regclass('public.orders') is null or to_regclass('public.order_items') is null then
    raise exception 'Preflight: products / orders / order_items not found.';
  end if;
  if to_regprocedure('public.is_admin()') is null or to_regprocedure('public.set_updated_at()') is null then
    raise exception 'Preflight: Phase 1 helper functions not found. Run phase-1-migration.sql first.';
  end if;
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise exception 'Preflight: Supabase Storage is not available in this project.';
  end if;
  for r in
    select 'table' as kind, table_name as nm from information_schema.tables
     where table_schema = 'public' and table_name in ('reviews', 'review_media')
       and not exists (select 1 from information_schema.columns c
                        where c.table_schema = 'public' and c.table_name = tables.table_name
                          and c.column_name in ('display_name', 'kind'))
  loop
    raise exception 'Preflight: public.% already exists with a different structure. Not touching it.', r.nm;
  end loop;
  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('word_count', 'review_status', 'submit_review', 'delete_my_review', 'admin_moderate_review')
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') <> 'hayum-phase-5-reviews' then
      raise exception 'Preflight: function public.%() already exists and is not from HAYUM. Not overwriting it.', r.proname;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 1. word_count: the same rule the website uses (words are separated by spaces)
-- ---------------------------------------------------------------------
create or replace function public.word_count(p text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when btrim(coalesce(p, '')) = '' then 0
              else array_length(regexp_split_to_array(btrim(p), '\s+'), 1) end;
$$;
comment on function public.word_count(text) is 'hayum-phase-5-reviews';

-- ---------------------------------------------------------------------
-- 2. tables
-- ---------------------------------------------------------------------
create table if not exists public.reviews (
  id           uuid primary key default gen_random_uuid(),
  product_id   text not null references public.products(id) on delete cascade,
  user_id      uuid references auth.users(id) on delete set null,
  order_id     uuid references public.orders(id) on delete set null,       -- the delivered order that makes this a verified purchase
  rating       int  not null check (rating between 1 and 5),
  body         text not null check (char_length(body) between 3 and 600 and public.word_count(body) between 1 and 50),
  display_name text not null check (char_length(display_name) between 1 and 60),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  moderated_by uuid references auth.users(id) on delete set null,
  moderated_at timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists reviews_one_per_user_product on public.reviews (product_id, user_id) where user_id is not null;
create index if not exists reviews_product_status_idx on public.reviews (product_id, status, created_at desc);
create index if not exists reviews_status_idx on public.reviews (status, created_at desc);

create table if not exists public.review_media (
  id         uuid primary key default gen_random_uuid(),
  review_id  uuid not null references public.reviews(id) on delete cascade,
  kind       text not null check (kind in ('image', 'video')),
  path       text not null check (char_length(path) between 10 and 200),   -- file path inside the review-media bucket
  created_at timestamptz not null default now()
);
create index if not exists review_media_review_idx on public.review_media (review_id);

-- ---------------------------------------------------------------------
-- 3. who can read what (nobody can write from the website: only the functions below)
--    Public: approved reviews.  A customer: their own reviews (so they can see "waiting for approval").  Admins: all.
-- ---------------------------------------------------------------------
revoke all on public.reviews, public.review_media from anon, authenticated;
grant select on public.reviews, public.review_media to anon, authenticated;
alter table public.reviews      enable row level security;
alter table public.review_media enable row level security;

drop policy if exists "reviews: public read approved" on public.reviews;
drop policy if exists "reviews: read own"             on public.reviews;
drop policy if exists "reviews: admin read"           on public.reviews;
create policy "reviews: public read approved" on public.reviews for select to anon, authenticated using (status = 'approved');
create policy "reviews: read own"             on public.reviews for select to authenticated using (user_id = (select auth.uid()));
create policy "reviews: admin read"           on public.reviews for select to authenticated using ((select public.is_admin()));

-- a media row is visible exactly when its review is visible (the reviews policies above decide)
drop policy if exists "review_media: read with review" on public.review_media;
create policy "review_media: read with review" on public.review_media for select to anon, authenticated
  using (exists (select 1 from public.reviews r where r.id = review_id));

-- ---------------------------------------------------------------------
-- 4. storage bucket for the photos / videos
--    Public bucket with unguessable file names (<user id>/<random>.<ext>): files are only linked from the site once
--    the review is approved. Size and file-type limits are enforced by the bucket itself.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-media', 'review-media', true, 26214400,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "review-media: customers upload to own folder" on storage.objects;
drop policy if exists "review-media: owners delete own files"        on storage.objects;
drop policy if exists "review-media: admin delete"                   on storage.objects;

-- only a customer with a paid order, only into their own folder
create policy "review-media: customers upload to own folder" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'review-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.orders o where o.user_id = (select auth.uid()) and o.payment_status = 'paid')
  );
create policy "review-media: owners delete own files" on storage.objects for delete to authenticated
  using (bucket_id = 'review-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "review-media: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'review-media' and (select public.is_admin()));

-- ---------------------------------------------------------------------
-- 5. review_status: may the signed-in customer review this product?
--    returns: 'login' | 'already' | 'ok' | 'not_buyer'
-- ---------------------------------------------------------------------
create or replace function public.review_status(p_product_id text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return 'login'; end if;
  if exists (select 1 from public.reviews where product_id = p_product_id and user_id = v_uid) then return 'already'; end if;
  if exists (select 1 from public.orders o join public.order_items i on i.order_id = o.id
              where o.user_id = v_uid and i.product_id = p_product_id
                and o.payment_status = 'paid' and o.fulfilment_status = 'delivered') then
    return 'ok';
  end if;
  return 'not_buyer';
end;
$$;
comment on function public.review_status(text) is 'hayum-phase-5-reviews';

-- ---------------------------------------------------------------------
-- 6. submit_review
--    p_media: [{"path": "<user id>/<file>.jpg", "kind": "image"}, ...]  (files were uploaded to the bucket first)
-- ---------------------------------------------------------------------
create or replace function public.submit_review(p_product_id text, p_rating int, p_body text, p_media jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_words  constant int := 50;
  c_max_images constant int := 4;
  c_max_videos constant int := 1;
  v_uid     uuid := auth.uid();
  v_body    text := btrim(coalesce(p_body, ''));
  v_order   uuid;
  v_pname   text;
  v_parts   text[];
  v_display text;
  v_id      uuid;
  v_m       jsonb;
  v_path    text;
  v_kind    text;
  v_images  int := 0;
  v_videos  int := 0;
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'HYM:INVALID:Please choose a star rating from 1 to 5.'; end if;
  if v_body = '' then raise exception 'HYM:INVALID:Please write a few words about the product.'; end if;
  if public.word_count(v_body) > c_max_words then raise exception 'HYM:INVALID:Please keep your review to % words or fewer.', c_max_words; end if;
  if char_length(v_body) > 600 then raise exception 'HYM:INVALID:Your review is too long.'; end if;

  if not exists (select 1 from public.products where id = p_product_id) then raise exception 'HYM:NOT_FOUND:Product not found.'; end if;
  if exists (select 1 from public.reviews where product_id = p_product_id and user_id = v_uid) then
    raise exception 'HYM:STATE:You have already reviewed this product.';
  end if;

  -- verified purchase: an order of theirs with this product that is Paid and Delivered
  select o.id into v_order from public.orders o join public.order_items i on i.order_id = o.id
   where o.user_id = v_uid and i.product_id = p_product_id and o.payment_status = 'paid' and o.fulfilment_status = 'delivered'
   order by o.created_at desc limit 1;
  if v_order is null then raise exception 'HYM:STATE:You can review a product after your order for it has been delivered.'; end if;

  -- the name shown on the site: first name + last initial
  select btrim(name) into v_pname from public.profiles where id = v_uid;
  if coalesce(v_pname, '') = '' then select split_part(email, '@', 1) into v_pname from auth.users where id = v_uid; end if;
  v_parts := regexp_split_to_array(btrim(coalesce(v_pname, '')), '\s+');
  v_display := left(coalesce(nullif(v_parts[1], ''), 'Customer')
                    || case when array_length(v_parts, 1) > 1 then ' ' || upper(left(v_parts[array_length(v_parts, 1)], 1)) || '.' else '' end, 60);

  -- the attached files: must be in the customer's own folder, already uploaded, with a matching file type
  if p_media is null or jsonb_typeof(p_media) <> 'array' then raise exception 'HYM:INVALID:Invalid attachments.'; end if;
  if jsonb_array_length(p_media) > c_max_images + c_max_videos then raise exception 'HYM:INVALID:Too many attachments.'; end if;
  for v_m in select value from jsonb_array_elements(p_media) loop
    v_path := v_m ->> 'path';
    v_kind := v_m ->> 'kind';
    if v_path is null or v_kind not in ('image', 'video') or position('..' in v_path) > 0
       or split_part(v_path, '/', 1) <> v_uid::text or char_length(v_path) not between 10 and 200 then
      raise exception 'HYM:INVALID:One of the attachments is not valid.';
    end if;
    if (v_kind = 'image' and lower(v_path) !~ '\.(jpe?g|png|webp)$') or (v_kind = 'video' and lower(v_path) !~ '\.(mp4|webm|mov)$') then
      raise exception 'HYM:INVALID:One of the attachments is not a supported file type.';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'review-media' and name = v_path) then
      raise exception 'HYM:INVALID:An attachment did not finish uploading. Please try again.';
    end if;
    if v_kind = 'image' then v_images := v_images + 1; else v_videos := v_videos + 1; end if;
  end loop;
  if v_images > c_max_images then raise exception 'HYM:INVALID:You can add up to % photos.', c_max_images; end if;
  if v_videos > c_max_videos then raise exception 'HYM:INVALID:You can add one video.'; end if;

  begin
    insert into public.reviews (product_id, user_id, order_id, rating, body, display_name)
    values (p_product_id, v_uid, v_order, p_rating, v_body, v_display)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'HYM:STATE:You have already reviewed this product.';
  end;

  insert into public.review_media (review_id, kind, path)
  select v_id, m ->> 'kind', m ->> 'path' from jsonb_array_elements(p_media) m;

  return jsonb_build_object('id', v_id, 'status', 'pending');
end;
$$;
comment on function public.submit_review(text, int, text, jsonb) is 'hayum-phase-5-reviews';

-- ---------------------------------------------------------------------
-- 7. delete_my_review: a customer removes their own review. Returns the file paths so the website can delete the files too.
-- ---------------------------------------------------------------------
create or replace function public.delete_my_review(p_review_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_paths jsonb;
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  select coalesce(jsonb_agg(path), '[]'::jsonb) into v_paths from public.review_media where review_id = p_review_id
     and exists (select 1 from public.reviews r where r.id = p_review_id and r.user_id = v_uid);
  delete from public.reviews where id = p_review_id and user_id = v_uid;
  if not found then raise exception 'HYM:NOT_FOUND:We could not find that review.'; end if;
  return jsonb_build_object('paths', v_paths);
end;
$$;
comment on function public.delete_my_review(uuid) is 'hayum-phase-5-reviews';

-- ---------------------------------------------------------------------
-- 8. admin_moderate_review: approve or reject (admins only)
-- ---------------------------------------------------------------------
create or replace function public.admin_moderate_review(p_review_id uuid, p_decision text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'HYM:AUTH:Please log in.'; end if;
  if not public.is_admin() then raise exception 'HYM:FORBIDDEN:Admin access only.'; end if;
  if coalesce(p_decision, '') not in ('approved', 'rejected', 'pending') then raise exception 'HYM:INVALID:Decision must be approved, rejected or pending.'; end if;

  update public.reviews set status = p_decision, moderated_by = v_uid, moderated_at = now() where id = p_review_id;
  if not found then raise exception 'HYM:NOT_FOUND:Review not found.'; end if;
  return jsonb_build_object('id', p_review_id, 'status', p_decision);
end;
$$;
comment on function public.admin_moderate_review(uuid, text) is 'hayum-phase-5-reviews';

-- ---------------------------------------------------------------------
-- 9. who may call what (Supabase gives EXECUTE to everyone by default: remove that first)
-- ---------------------------------------------------------------------
revoke all on function public.review_status(text)                    from public, anon, authenticated;
revoke all on function public.submit_review(text, int, text, jsonb)  from public, anon, authenticated;
revoke all on function public.delete_my_review(uuid)                 from public, anon, authenticated;
revoke all on function public.admin_moderate_review(uuid, text)      from public, anon, authenticated;
grant execute on function public.review_status(text)                   to authenticated;
grant execute on function public.submit_review(text, int, text, jsonb) to authenticated;
grant execute on function public.delete_my_review(uuid)                to authenticated;
grant execute on function public.admin_moderate_review(uuid, text)     to authenticated;

commit;

-- =====================================================================
-- AFTER RUNNING (optional sanity checks):
--   select proname, prosecdef from pg_proc where proname in ('review_status','submit_review','delete_my_review','admin_moderate_review');  -- 4 rows, prosecdef = true
--   select id, public, file_size_limit from storage.buckets where id = 'review-media';                                                     -- 1 row
--   select has_table_privilege('authenticated', 'public.reviews', 'INSERT');                                                               -- false
--   select has_function_privilege('anon', 'public.submit_review(text,int,text,jsonb)', 'EXECUTE');                                         -- false
-- =====================================================================
