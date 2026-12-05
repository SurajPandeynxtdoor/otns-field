-- Dashboard admins (role 'admin') can do everything a manager can in the dashboard, except:
--   * change anyone's role (including their own), and
--   * edit or switch off a manager's account.
-- Only the manager can do those. Changes made with the Secret key (the dashboard's server
-- account, used when the manager adds an admin) are allowed.

create function public.profiles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;            -- server account / SQL editor
  if public.my_role() = 'manager' then return new; end if;  -- the manager can change anything
  if new.role is distinct from old.role then
    raise exception 'Only the manager can change roles';
  end if;
  if old.role = 'manager' then
    raise exception 'Only the manager can change the manager''s account';
  end if;
  return new;
end $$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

revoke execute on function public.profiles_guard() from public, anon, authenticated;
