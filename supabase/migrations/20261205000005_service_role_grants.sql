-- Newer Supabase projects no longer give the server-side "service_role" access to tables
-- automatically. The dashboard uses it (with the Secret key) for the /setup page and for
-- creating rep logins, so grant it explicitly. service_role already bypasses row-level
-- security; this only adds the basic table permissions it was missing.

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Same for anything added by future migrations.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
