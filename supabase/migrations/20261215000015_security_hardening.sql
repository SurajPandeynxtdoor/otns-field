-- Security hardening (review of 15 Dec 2026).
--
-- 1. Signed-in users had table rights they never use (TRUNCATE, TRIGGER, REFERENCES). The API
--    can't reach them today, but take them away so nothing ever can.
-- 2. Logins can only come from the dashboard. If "Allow new users to sign up" were ever switched
--    on in Supabase, a stranger could make a login and the database would have treated him as a
--    rep. Now a login the dashboard didn't create (no otf_invited flag) gets a switched-off
--    profile, and switched-off people can't read the catalog, distributors or settings, or record
--    attendance, GPS, visits, outlets or orders.
-- 3. A rep could change a visit after check-in (its place, distance from the shop, the
--    fake-GPS flag) or check in at an outlet that isn't on his routes. Now only the check-out
--    details of a visit can change, and check-in needs an outlet he can see.
-- 4. A rep could change his punch-in time and place, or punch in for a day long past. Now the
--    punch-in can't be changed, punch-out can be set once, and times must be close to now
--    (a few days' leeway for phones that were offline).
-- 5. GPS points far in the future or more than 7 days old are dropped silently (dropping
--    rather than refusing, so one bad point never blocks a phone's queue).

-- 1 ---------------------------------------------------------------------------------------------
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, trigger, references on tables from anon, authenticated;

-- 2 ---------------------------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, phone, role, distributor_id, active)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(coalesce(new.email, ''), '@', 1), 'User'),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    'rep',
    nullif(new.raw_user_meta_data ->> 'distributor_id', '')::uuid,
    coalesce((new.raw_app_meta_data ->> 'otf_invited')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Is the signed-in person a switched-on member of the team?
create function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from public.profiles where id = auth.uid()), false)
$$;
revoke execute on function public.is_active_user() from public, anon;
grant execute on function public.is_active_user() to authenticated;

drop policy products_read on public.products;
create policy products_read on public.products for select to authenticated using (public.is_active_user());
drop policy distributors_read on public.distributors;
create policy distributors_read on public.distributors for select to authenticated using (public.is_active_user());
drop policy settings_read on public.settings;
create policy settings_read on public.settings for select to authenticated using (public.is_active_user());

drop policy attendance_insert on public.attendance;
create policy attendance_insert on public.attendance for insert to authenticated with check (rep_id = auth.uid() and public.is_active_user());
drop policy pings_insert on public.location_pings;
create policy pings_insert on public.location_pings for insert to authenticated with check (rep_id = auth.uid() and public.is_active_user());

-- 3 ---------------------------------------------------------------------------------------------
drop policy visits_insert on public.visits;
create policy visits_insert on public.visits for insert to authenticated with check (
  rep_id = auth.uid() and public.is_active_user()
  and retailer_id in (select r.id from public.retailers r where r.created_by = auth.uid() or r.beat_id in (select public.my_beat_ids()))
);

-- Updates from the app or dashboard may only fill in the check-out side of a visit.
-- (Runs as the caller, so the database's own functions are not limited by it.)
create function public.visits_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user = 'authenticated' and not public.is_manager() then
    new.rep_id := old.rep_id;
    new.retailer_id := old.retailer_id;
    new.work_date := old.work_date;
    new.checkin_at := old.checkin_at;
    new.lat := old.lat;
    new.lng := old.lng;
    new.accuracy := old.accuracy;
    new.mocked := old.mocked;
    new.distance_m := old.distance_m;
    new.outside_geofence := old.outside_geofence;
    new.created_at := old.created_at;
    if new.checkout_at is not null and (new.checkout_at < old.checkin_at or new.checkout_at > now() + interval '10 minutes') then
      raise exception 'Check-out time is not valid';
    end if;
  end if;
  return new;
end $$;
create trigger visits_guard before update on public.visits for each row execute function public.visits_guard();

-- check-in time must be close to now too (phones may be offline for a few days)
create function public.visits_time_check() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user = 'authenticated' and not public.is_manager()
     and (new.checkin_at > now() + interval '10 minutes' or new.checkin_at < now() - interval '7 days') then
    raise exception 'Check-in time is not valid';
  end if;
  return new;
end $$;
create trigger visits_time_check before insert on public.visits for each row execute function public.visits_time_check();

-- 4 ---------------------------------------------------------------------------------------------
create function public.attendance_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user <> 'authenticated' or public.is_manager() then return new; end if;
  if tg_op = 'INSERT' then
    if new.started_at > now() + interval '10 minutes' or new.started_at < now() - interval '7 days' then
      raise exception 'Punch-in time is not valid';
    end if;
    if new.work_date <> public.ist_date(new.started_at) then raise exception 'Punch-in date is not valid'; end if;
  else
    new.rep_id := old.rep_id;
    new.work_date := old.work_date;
    new.started_at := old.started_at;
    new.start_lat := old.start_lat;
    new.start_lng := old.start_lng;
    if old.ended_at is not null then
      -- already punched out: nothing more to change
      new.ended_at := old.ended_at;
      new.end_lat := old.end_lat;
      new.end_lng := old.end_lng;
    elsif new.ended_at is not null and (new.ended_at < old.started_at or new.ended_at > now() + interval '10 minutes') then
      raise exception 'Punch-out time is not valid';
    end if;
  end if;
  if new.ended_at is not null and new.ended_at < new.started_at then raise exception 'Punch-out is before punch-in'; end if;
  return new;
end $$;
-- runs before attendance_km (triggers fire in name order), so km is worked out on the checked times
create trigger attendance_guard before insert or update on public.attendance for each row execute function public.attendance_guard();

-- 5 ---------------------------------------------------------------------------------------------
create function public.pings_time_check() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user = 'authenticated'
     and (new.recorded_at > now() + interval '10 minutes' or new.recorded_at < now() - interval '7 days') then
    return null; -- drop it quietly
  end if;
  return new;
end $$;
create trigger pings_time_check before insert on public.location_pings for each row execute function public.pings_time_check();

-- orders only from switched-on people
create or replace function public.submit_order_active_check() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_active_user() then raise exception 'Your login is switched off'; end if;
  return new;
end $$;
create trigger orders_active_check before insert on public.orders for each row execute function public.submit_order_active_check();

drop policy retailers_insert on public.retailers;
create policy retailers_insert on public.retailers for insert to authenticated with check (
  public.is_manager() or (created_by = auth.uid() and public.is_active_user() and beat_id in (select public.my_beat_ids()))
);
