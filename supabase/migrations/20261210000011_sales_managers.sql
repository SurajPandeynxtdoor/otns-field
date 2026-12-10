-- Two tiers of sales reps: a sales manager is a rep (works in the field with the app like any
-- rep) who also looks after a team of reps. Each rep can report to one sales manager.
-- A sales manager signs in to the dashboard with his mobile + PIN and sees only his team's
-- data (and his own). For his team he can approve or reject new outlets and update orders.
-- Everything else (catalog, beats, team, settings) stays with the manager and admins.

alter table public.profiles
  add column team_lead boolean not null default false,
  add column reports_to uuid references public.profiles (id) on delete set null;
create index profiles_reports_to_idx on public.profiles (reports_to);
alter table public.profiles add constraint profiles_not_own_manager check (reports_to is distinct from id);

-- Is the signed-in user an active sales manager?
create function public.is_team_lead() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select team_lead and active and role = 'rep' from public.profiles where id = auth.uid()), false)
$$;

-- The reps who report to the signed-in sales manager (not himself; his own data he already sees).
create function public.my_team_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p
  where p.reports_to = auth.uid() and public.is_team_lead()
$$;

revoke execute on function public.is_team_lead() from public, anon;
revoke execute on function public.my_team_ids() from public, anon;
grant execute on function public.is_team_lead() to authenticated;
grant execute on function public.my_team_ids() to authenticated;

-- ---- what a sales manager can read (adds to the existing rules) ----
create policy profiles_team_read on public.profiles for select to authenticated using (id in (select public.my_team_ids()));
create policy beats_team_read on public.beats for select to authenticated using (rep_id in (select public.my_team_ids()));
create policy retailers_team_read on public.retailers for select to authenticated using (
  created_by in (select public.my_team_ids())
  or beat_id in (select b.id from public.beats b where b.rep_id in (select public.my_team_ids()))
);
create policy attendance_team_read on public.attendance for select to authenticated using (rep_id in (select public.my_team_ids()));
create policy pings_team_read on public.location_pings for select to authenticated using (rep_id in (select public.my_team_ids()));
create policy visits_team_read on public.visits for select to authenticated using (rep_id in (select public.my_team_ids()));
create policy orders_team_read on public.orders for select to authenticated using (rep_id in (select public.my_team_ids()));
create policy order_items_team_read on public.order_items for select to authenticated using (
  order_id in (select o.id from public.orders o where o.rep_id in (select public.my_team_ids()))
);
create policy order_history_team_read on public.order_status_history for select to authenticated using (
  order_id in (select o.id from public.orders o where o.rep_id in (select public.my_team_ids()))
);
create policy photos_team_read on storage.objects for select to authenticated using (
  bucket_id = 'photos' and (storage.foldername(name))[1] in (select id::text from public.my_team_ids() as t(id))
);

-- ---- what a sales manager can change: outlet approval and order status, for his team only ----
create policy retailers_team_decide on public.retailers for update to authenticated
  using (created_by in (select public.my_team_ids()) or beat_id in (select b.id from public.beats b where b.rep_id in (select public.my_team_ids())))
  with check (created_by in (select public.my_team_ids()) or beat_id in (select b.id from public.beats b where b.rep_id in (select public.my_team_ids())));
create policy orders_team_status on public.orders for update to authenticated
  using (rep_id in (select public.my_team_ids()))
  with check (rep_id in (select public.my_team_ids()));

-- A sales manager's update may change only the status (and an outlet's reject reason); any
-- other edited column is put back.
-- These run as the caller (security invoker) so they can tell a direct update from the app or
-- dashboard (current_user = 'authenticated') from one made inside the database's own functions
-- (check-in pinning an outlet's location, submit_order filling in totals), which must go through.
create or replace function public.retailers_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
declare v_status public.retailer_status; v_reason text;
begin
  if tg_op = 'INSERT' then
    -- reps' new outlets always start as pending (SQL editor / service role inserts are left alone)
    if auth.uid() is not null and not public.is_manager() then
      new.status := 'pending';
      new.created_by := auth.uid();
      new.decided_by := null;
      new.decided_at := null;
    end if;
  else
    if current_user = 'authenticated' and not public.is_manager() then
      v_status := new.status;
      v_reason := new.reject_reason;
      new := old;
      new.status := v_status;
      new.reject_reason := v_reason;
    end if;
    if new.status is distinct from old.status then
      new.decided_by := auth.uid();
      new.decided_at := now();
    end if;
  end if;
  if new.gstin = '' then new.gstin := null; end if;
  return new;
end $$;

create function public.orders_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
declare v_status public.order_status;
begin
  if current_user = 'authenticated' and not public.is_manager() then
    v_status := new.status;
    new := old;
    new.status := v_status;
  end if;
  return new;
end $$;

create trigger orders_guard before update on public.orders
  for each row execute function public.orders_guard();

-- ---- live map and kilometres for the team ----
create or replace function public.rep_trails(p_date date)
returns table (rep_id uuid, points jsonb, last_at timestamptz, last_lat double precision, last_lng double precision, km numeric, mocked_count integer, ping_count integer)
language sql stable security definer set search_path = public as $$
  with p as (
    select rep_id, recorded_at, lat, lng, mocked,
           row_number() over w as rn,
           count(*) over (partition by rep_id) as n
    from public.location_pings
    where recorded_at >= (p_date::timestamp at time zone 'Asia/Kolkata')
      and recorded_at < ((p_date + 1)::timestamp at time zone 'Asia/Kolkata')
      and (public.is_manager() or rep_id = auth.uid() and public.is_team_lead() or rep_id in (select public.my_team_ids()))
    window w as (partition by rep_id order by recorded_at)
  )
  select rep_id,
         jsonb_agg(jsonb_build_array(round(lat::numeric, 5), round(lng::numeric, 5)) order by recorded_at)
           filter (where rn = 1 or rn = n or rn % greatest(1, ceil(n / 150.0)::int) = 0),
         max(recorded_at),
         (array_agg(lat order by recorded_at desc))[1],
         (array_agg(lng order by recorded_at desc))[1],
         public.day_km(rep_id, (p_date::timestamp at time zone 'Asia/Kolkata'), ((p_date + 1)::timestamp at time zone 'Asia/Kolkata')),
         (count(*) filter (where mocked))::int,
         count(*)::int
  from p
  group by rep_id
$$;
grant execute on function public.rep_trails(date) to authenticated;
revoke execute on function public.rep_trails(date) from anon, public;

create or replace function public.refresh_day_km(p_rep uuid, p_date date) returns numeric
language plpgsql security definer set search_path = public as $$
declare v numeric;
begin
  if not (public.is_manager() or p_rep in (select public.my_team_ids()) or (p_rep = auth.uid() and public.is_team_lead())) then
    raise exception 'Not allowed';
  end if;
  update public.attendance set ended_at = ended_at
  where rep_id = p_rep and work_date = p_date and ended_at is not null
  returning km into v;
  return v;
end $$;
revoke execute on function public.refresh_day_km(uuid, date) from public, anon;
grant execute on function public.refresh_day_km(uuid, date) to authenticated;
