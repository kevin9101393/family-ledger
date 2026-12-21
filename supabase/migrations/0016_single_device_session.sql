-- 0016_single_device_session.sql
-- Restrict each user account to a single active signed-in device.
-- Signing in on a new device stamps a fresh active_session_id, revokes other
-- Supabase sessions, and broadcasts via Realtime to immediately sign out the
-- previous device.

alter table public.profiles
  add column if not exists active_session_id text;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;
