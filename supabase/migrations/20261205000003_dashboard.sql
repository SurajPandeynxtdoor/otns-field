-- Functions the manager dashboard uses. Each returns nothing unless the caller is a manager.

-- One row per rep for a day: a thinned-out GPS trail (max ~150 points) plus last position and distance.
create function public.rep_trails(p_date date)
returns table (rep_id uuid, points jsonb, last_at timestamptz, last_lat double precision, last_lng double precision, km numeric, mocked_count integer, ping_count integer)
language sql stable security definer set search_path = public as $$
  with p as (
    select rep_id, recorded_at, lat, lng, mocked,
           row_number() over w as rn,
           count(*) over (partition by rep_id) as n,
           lag(lat) over w as plat,
           lag(lng) over w as plng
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
         round((sum(coalesce(public.haversine_m(plat, plng, lat, lng), 0)) / 1000)::numeric, 1),
         (count(*) filter (where mocked))::int,
         count(*)::int
  from p
  group by rep_id
$$;

grant execute on function public.rep_trails(date) to authenticated;
revoke execute on function public.rep_trails(date) from anon, public;
