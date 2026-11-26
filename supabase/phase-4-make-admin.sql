-- =====================================================================
-- HAYUM  ·  ONE-TIME ADMIN SETUP  ·  run MANUALLY, SEPARATELY from phase-4-admin-orders.sql
--
-- This makes ONE account an admin by setting app_metadata.role = 'admin' on it.
-- (app_metadata can only be changed from the dashboard / SQL Editor / service role - customers cannot edit it.)
--
-- BEFORE YOU RUN IT
--   1. Replace REPLACE_WITH_YOUR_ACCOUNT_EMAIL below with the exact email of the account you log in
--      to the website with (for a Google login, the Google account's email). I did not guess it.
--   2. Keep the quotes. Run it ONCE in Supabase -> SQL Editor.
--   3. It stops with an error (and changes nothing) if the placeholder is still there or if the email
--      does not match exactly one account.
--
-- AFTER YOU RUN IT
--   The admin role is stored inside your login token, which is issued when you sign in.
--   You MUST LOG OUT of the website and LOG IN AGAIN (or wait up to ~1 hour) before it takes effect.
--
-- Use a strong, unique password for this account and turn on two-factor authentication if you can.
-- =====================================================================

do $$
declare
  v_email text := 'hayum.mma@gmail.com';      -- <<< EDIT THIS LINE ONLY
  v_rows  int;
begin
  if v_email like 'REPLACE%' or position('@' in v_email) = 0 then
    raise exception 'Edit v_email first: put your real account email between the quotes.';
  end if;

  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
   where lower(email) = lower(v_email);
  get diagnostics v_rows = row_count;

  if v_rows <> 1 then
    raise exception 'Expected to update exactly 1 account for %, but matched %. Nothing was changed.', v_email, v_rows;
  end if;
end $$;

-- Check (edit the email here too): raw_app_meta_data should now contain  "role": "admin"
-- select email, raw_app_meta_data from auth.users where lower(email) = lower('REPLACE_WITH_YOUR_ACCOUNT_EMAIL');


-- =====================================================================
-- TO REMOVE ADMIN LATER (separate, only if ever needed - not run now):
--   update auth.users
--      set raw_app_meta_data = raw_app_meta_data - 'role'
--    where lower(email) = lower('REPLACE_WITH_THAT_ACCOUNT_EMAIL');
-- The person is logged out of admin once their token expires (up to ~1 hour) or they sign in again.
-- =====================================================================
