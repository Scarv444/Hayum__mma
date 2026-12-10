-- =====================================================================
-- HAYUM  ·  Phase 6  ·  Anyone can write a review (no login, no purchase needed)
--
-- WHAT THIS DOES (plain English)
--   * submit_guest_review(product, name, rating, text, media): anyone can send a review with their name.
--     It goes LIVE straight away (no approval). An admin can still remove one at /admin/reviews.
--   * Anyone can upload review photos / videos, only into the "guest/" folder of the review-media bucket.
--     The bucket's size (25 MB) and file-type limits from Phase 5 still apply.
--   * Flood limits, because no login is needed:
--       uploads: 60 per hour and 300 per day        reviews: 30 per hour
--
-- Needs Phase 5 (phase-5-reviews.sql) to have been run first.
-- How to run: Supabase Dashboard -> SQL Editor -> paste -> Run. Safe to re-run.
-- =====================================================================

begin;

do $$
begin
  if to_regclass('public.reviews') is null or to_regclass('public.review_media') is null then
    raise exception 'Preflight: run phase-5-reviews.sql first.';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. uploads without logging in
-- ---------------------------------------------------------------------
create or replace function public.guest_uploads_open()
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  select count(*) filter (where created_at > now() - interval '1 hour') < 60 and count(*) < 300
    from storage.objects
   where bucket_id = 'review-media' and name like 'guest/%' and created_at > now() - interval '1 day';
$$;

drop policy if exists "review-media: anyone uploads to guest folder" on storage.objects;
create policy "review-media: anyone uploads to guest folder" on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'review-media'
    and name ~ '^guest/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|mp4|webm|mov)$'
    and public.guest_uploads_open()
  );

-- ---------------------------------------------------------------------
-- 2. submit_guest_review
--    p_media: [{"path": "guest/<file>.jpg", "kind": "image"}, ...]  (files were uploaded to the bucket first)
-- ---------------------------------------------------------------------
create or replace function public.submit_guest_review(p_product_id text, p_name text, p_rating int, p_body text, p_media jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name   text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_body   text := btrim(coalesce(p_body, ''));
  v_id     uuid;
  v_m      jsonb;
  v_path   text;
  v_kind   text;
  v_images int := 0;
  v_videos int := 0;
begin
  if char_length(v_name) not between 1 and 40 then raise exception 'HYM:INVALID:Please enter your name (up to 40 letters).'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'HYM:INVALID:Please choose a star rating from 1 to 5.'; end if;
  if char_length(v_body) < 3 then raise exception 'HYM:INVALID:Please write a few words about the product.'; end if;
  if public.word_count(v_body) > 50 then raise exception 'HYM:INVALID:Please keep your review to 50 words or fewer.'; end if;
  if char_length(v_body) > 600 then raise exception 'HYM:INVALID:Your review is too long.'; end if;
  if not exists (select 1 from public.products where id = p_product_id) then raise exception 'HYM:NOT_FOUND:Product not found.'; end if;

  if (select count(*) from public.reviews where user_id is null and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'HYM:BUSY:We are receiving a lot of reviews right now. Please try again later.';
  end if;

  if p_media is null or jsonb_typeof(p_media) <> 'array' then raise exception 'HYM:INVALID:Invalid attachments.'; end if;
  if jsonb_array_length(p_media) > 5 then raise exception 'HYM:INVALID:Too many attachments.'; end if;
  for v_m in select value from jsonb_array_elements(p_media) loop
    v_path := v_m ->> 'path';
    v_kind := v_m ->> 'kind';
    if v_path is null or v_kind is null or v_kind not in ('image', 'video')
       or (v_kind = 'image' and v_path !~ '^guest/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$')
       or (v_kind = 'video' and v_path !~ '^guest/[0-9a-f-]{36}\.(mp4|webm|mov)$') then
      raise exception 'HYM:INVALID:One of the attachments is not valid.';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'review-media' and name = v_path)
       or exists (select 1 from public.review_media where path = v_path) then
      raise exception 'HYM:INVALID:An attachment did not upload properly. Please try again.';
    end if;
    if v_kind = 'image' then v_images := v_images + 1; else v_videos := v_videos + 1; end if;
  end loop;
  if v_images > 4 then raise exception 'HYM:INVALID:You can add up to 4 photos.'; end if;
  if v_videos > 1 then raise exception 'HYM:INVALID:You can add one video.'; end if;

  insert into public.reviews (product_id, rating, body, display_name, status)
  values (p_product_id, p_rating, v_body, v_name, 'approved')
  returning id into v_id;

  insert into public.review_media (review_id, kind, path)
  select v_id, m ->> 'kind', m ->> 'path' from jsonb_array_elements(p_media) m;

  return jsonb_build_object('id', v_id, 'status', 'approved');
end;
$$;

revoke all on function public.guest_uploads_open()                                  from public, anon, authenticated;
revoke all on function public.submit_guest_review(text, text, int, text, jsonb)     from public, anon, authenticated;
grant execute on function public.guest_uploads_open()                               to anon, authenticated;
grant execute on function public.submit_guest_review(text, text, int, text, jsonb)  to anon, authenticated;

-- reviews that were still waiting for approval go live too
update public.reviews set status = 'approved' where status = 'pending';

commit;
