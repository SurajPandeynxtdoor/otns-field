-- Tidy-ups from Supabase's security advisor. No behaviour changes for the apps.

-- 1. Pin the search path on the two small helper functions.
alter function public.haversine_m(double precision, double precision, double precision, double precision) set search_path = pg_catalog, public;
alter function public.ist_date(timestamptz) set search_path = pg_catalog, public;

-- 2. Trigger functions are only ever run by the database itself, never called through the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.retailers_guard() from public, anon, authenticated;
revoke execute on function public.visits_geofence() from public, anon, authenticated;
revoke execute on function public.orders_status_log() from public, anon, authenticated;

-- 3. Helpers used inside the security rules: signed-in users need them, signed-out visitors don't.
revoke execute on function public.my_role() from public, anon;
revoke execute on function public.is_manager() from public, anon;
revoke execute on function public.my_beat_ids() from public, anon;
grant execute on function public.my_role() to authenticated;
grant execute on function public.is_manager() to authenticated;
grant execute on function public.my_beat_ids() to authenticated;
