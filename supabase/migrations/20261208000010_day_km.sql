-- Kilometres travelled in a working day, worked out from the GPS trail.
--
-- Raw GPS jitters (a phone lying on a table "moves" a few metres every minute) and now and
-- then jumps far away for one reading. Adding up every step would overcount, so:
--   * readings from a fake-GPS app, or less accurate than 100 m, are ignored;
--   * a step shorter than 30 m (or than the reading's accuracy) is treated as standing still;
--   * a step faster than 150 km/h is a glitch and skipped; if the trail then carries on from
--     the far point, the trail restarts there without counting the jump.
-- The dashboard's timeline (apps/web/lib/distance.ts) uses exactly the same rules, so its
-- per-leg distances add up to this total. Keep the two in step.

create or replace function public.day_km(p_rep uuid, p_from timestamptz, p_to timestamptz)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  r record;
  has_last boolean := false;
  l_lat double precision; l_lng double precision; l_at timestamptz;
  has_cand boolean := false;
  c_lat double precision; c_lng double precision; c_at timestamptz;
  d double precision; dt double precision;
  total double precision := 0;
begin
  for r in
    select lat, lng, accuracy, recorded_at from public.location_pings
    where rep_id = p_rep and recorded_at >= p_from and recorded_at <= p_to
      and not mocked and (accuracy is null or accuracy <= 100)
    order by recorded_at
  loop
    if not has_last then
      has_last := true; l_lat := r.lat; l_lng := r.lng; l_at := r.recorded_at;
      continue;
    end if;
    d := public.haversine_m(l_lat, l_lng, r.lat, r.lng);
    dt := extract(epoch from r.recorded_at - l_at);
    if d < greatest(30, coalesce(r.accuracy, 0)) then
      has_cand := false;
      continue;
    end if;
    if dt <= 0 or d / dt > 41.7 then
      -- too fast: remember it; if the next reading agrees with it, restart the trail there
      if has_cand then
        dt := extract(epoch from r.recorded_at - c_at);
        if dt > 0 and public.haversine_m(c_lat, c_lng, r.lat, r.lng) / dt <= 41.7 then
          l_lat := r.lat; l_lng := r.lng; l_at := r.recorded_at;
          has_cand := false;
          continue;
        end if;
      end if;
      has_cand := true; c_lat := r.lat; c_lng := r.lng; c_at := r.recorded_at;
      continue;
    end if;
    total := total + d;
    l_lat := r.lat; l_lng := r.lng; l_at := r.recorded_at;
    has_cand := false;
  end loop;
  return round((total / 1000)::numeric, 1);
end $$;
revoke execute on function public.day_km(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- The day's kilometres are saved on punch-out (and worked out again whenever the row changes).
alter table public.attendance add column km numeric(7, 1);

create or replace function public.attendance_km() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ended_at is null then
    new.km := null;
  else
    new.km := public.day_km(new.rep_id, new.started_at, new.ended_at);
  end if;
  return new;
end $$;
revoke execute on function public.attendance_km() from public, anon, authenticated;
create trigger attendance_km before insert or update on public.attendance
  for each row execute function public.attendance_km();

-- Points that reach the server after punch-out (phone was offline) are picked up when the
-- manager opens that day: this re-saves the day's kilometres. Managers only.
create or replace function public.refresh_day_km(p_rep uuid, p_date date) returns numeric
language plpgsql security definer set search_path = public as $$
declare v numeric;
begin
  if not public.is_manager() then raise exception 'Not allowed'; end if;
  update public.attendance set ended_at = ended_at
  where rep_id = p_rep and work_date = p_date and ended_at is not null
  returning km into v;
  return v;
end $$;
revoke execute on function public.refresh_day_km(uuid, date) from public, anon;
grant execute on function public.refresh_day_km(uuid, date) to authenticated;

-- Existing finished days get their kilometres now.
update public.attendance set ended_at = ended_at where ended_at is not null;

-- The live map's distance uses the same rules.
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
      and public.is_manager()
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
