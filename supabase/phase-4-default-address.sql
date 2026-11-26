-- =====================================================================
-- HAYUM  ·  Phase 4  ·  Default saved delivery address  ·  FOR REVIEW — NOT YET RUN
--
-- WHAT THIS DOES (plain English)
--   * Adds ONE column to the existing profiles table: default_address. It holds the customer's saved delivery
--     address (name, phone, house, address, landmark, PIN). One profile = one customer = one default address,
--     so "one default address per customer" is automatic. No new table.
--   * Adds ONE way to write it: save_default_address(address, phone).
--       - signed-in customers only, and it always writes to THEIR OWN profile (it uses auth.uid(), never an id
--         passed in by the browser), so nobody can save an address onto someone else's account,
--       - checks every field with the same rules create_order() uses for a delivery address,
--       - the website calls it only AFTER an order was created successfully.
--   * Reading uses the existing profile rules: a customer can read only their own row (admins can read profiles
--     already). The browser still has NO permission to write this column directly.
--
-- WHAT THIS DOES NOT DO
--   * Does not touch orders or order_items. Every order keeps its own copy of the address it was placed with
--     (orders.shipping_address); changing the saved default never alters an old order.
--   * Does not change create_order(), payments, stock, carts, or any existing policy or grant.
--   * "Additional details / notes" are per-order and are NOT saved to the profile.
--
-- Safe to run BEFORE or AFTER deploying the new website code: until this is run, checkout simply behaves as
-- before (empty form, nothing saved) and orders still work.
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
  if to_regclass('public.profiles') is null then
    raise exception 'Preflight: public.profiles not found. Run phase-1-migration.sql first.';
  end if;
  for r in
    select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'save_default_address'
  loop
    if coalesce(obj_description(r.oid, 'pg_proc'), '') <> 'hayum-phase-4-address' then
      raise exception 'Preflight: function public.save_default_address() already exists and is not from HAYUM. Not overwriting it.';
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 1. The column. Existing profiles get NULL = "no saved address yet". Nothing else changes.
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists default_address jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_default_address_shape' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_default_address_shape check (
      default_address is null
      or (jsonb_typeof(default_address) = 'object'
          and default_address ?& array['name', 'phone', 'house', 'address', 'landmark', 'pin']
          and pg_column_size(default_address) <= 2048));
  end if;
end $$;

-- The browser may read this column (the existing "read own" policy limits rows to the customer's own) but may not
-- write it: the existing grant only lets customers update name and phone. This line just makes that explicit.
revoke update (default_address) on public.profiles from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. save_default_address: the only way to set the default address.
--    p_address : {"name","house","address","landmark","pin"}  (anything else, e.g. "notes", is ignored)
--    p_phone   : contact number
--    Rules are the same as the delivery-address rules inside create_order().
-- ---------------------------------------------------------------------
create or replace function public.save_default_address(p_address jsonb, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_name     text;
  v_house    text;
  v_addr     text;
  v_pin      text;
  v_landmark text;
  v_phone    text;
begin
  if v_uid is null then
    raise exception 'HYM:AUTH:Please log in.';
  end if;
  if p_address is null or jsonb_typeof(p_address) <> 'object' then
    raise exception 'HYM:ADDRESS:Please enter your delivery details.';
  end if;

  v_name     := btrim(coalesce(p_address ->> 'name', ''));
  v_house    := btrim(coalesce(p_address ->> 'house', ''));
  v_addr     := btrim(coalesce(p_address ->> 'address', ''));
  v_pin      := btrim(coalesce(p_address ->> 'pin', ''));
  v_landmark := btrim(coalesce(p_address ->> 'landmark', ''));
  if char_length(v_name) not between 2 and 100     then raise exception 'HYM:ADDRESS:Please enter your full name.'; end if;
  if char_length(v_house) not between 1 and 50     then raise exception 'HYM:ADDRESS:Please enter your house number.'; end if;
  if char_length(v_addr) not between 5 and 300     then raise exception 'HYM:ADDRESS:Please enter your address.'; end if;
  if v_pin !~ '^[0-9]{6}$'                         then raise exception 'HYM:ADDRESS:Enter a valid 6-digit area code.'; end if;
  if char_length(v_landmark) not between 2 and 100 then raise exception 'HYM:ADDRESS:Please enter a nearby landmark.'; end if;

  v_phone := regexp_replace(coalesce(p_phone, ''), '[\s\-]', '', 'g');
  if v_phone !~ '^\+?[0-9]{10,15}$' then
    raise exception 'HYM:PHONE:Please enter a valid phone number.';
  end if;

  -- Writes ONLY the signed-in customer's own profile. (The profile row normally exists from signup;
  -- the insert branch covers the rare account that has none.)
  insert into public.profiles (id, default_address)
  values (v_uid, jsonb_build_object('name', v_name, 'phone', v_phone, 'house', v_house,
                                    'address', v_addr, 'landmark', v_landmark, 'pin', v_pin))
  on conflict (id) do update set default_address = excluded.default_address;
end;
$$;
comment on function public.save_default_address(jsonb, text) is 'hayum-phase-4-address';

-- Supabase gives EXECUTE to everyone by default: remove that, then allow signed-in customers only.
revoke all on function public.save_default_address(jsonb, text) from public, anon, authenticated;
grant execute on function public.save_default_address(jsonb, text) to authenticated;

commit;

-- =====================================================================
-- AFTER RUNNING (optional sanity checks):
--   select column_name, data_type from information_schema.columns
--    where table_name = 'profiles' and column_name = 'default_address';                  -- 1 row, jsonb
--   select proname, prosecdef from pg_proc where proname = 'save_default_address';      -- 1 row, prosecdef = true
--   select has_column_privilege('authenticated', 'public.profiles', 'default_address', 'UPDATE');   -- false
--   select has_function_privilege('anon', 'public.save_default_address(jsonb,text)', 'EXECUTE');    -- false
-- =====================================================================
