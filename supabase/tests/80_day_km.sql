-- Run after 70_multi_distributor.sql: kilometres from a GPS trail, ignoring jitter and glitches.
\set ON_ERROR_STOP 0
reset role;
-- Rahul drives north: a reading every 60 s, each ~556 m on (0.005° latitude), 10 steps = ~5.6 km.
insert into location_pings (rep_id, recorded_at, lat, lng, accuracy, source)
select '00000000-0000-0000-0000-00000000000b', '2026-01-10 04:00:00+00'::timestamptz + make_interval(mins => i), 18.5 + i * 0.005, 73.8, 10, 'bg'
from generate_series(0, 10) i;
-- standing still at the end: jitter of a few metres every minute for 30 minutes
insert into location_pings (rep_id, recorded_at, lat, lng, accuracy, source)
select '00000000-0000-0000-0000-00000000000b', '2026-01-10 04:10:30+00'::timestamptz + make_interval(mins => i), 18.55 + (i % 2) * 0.00005, 73.8, 15, 'bg'
from generate_series(1, 30) i;
-- one glitch 50 km away, one very inaccurate reading, one fake-GPS reading
insert into location_pings (rep_id, recorded_at, lat, lng, accuracy, mocked, source) values
 ('00000000-0000-0000-0000-00000000000b','2026-01-10 04:05:30+00', 18.95, 73.8, 20, false, 'bg'),
 ('00000000-0000-0000-0000-00000000000b','2026-01-10 04:06:30+00', 18.60, 73.9, 900, false, 'bg'),
 ('00000000-0000-0000-0000-00000000000b','2026-01-10 04:07:30+00', 18.70, 73.9, 5, true, 'bg');
select 'km ignores jitter and glitches', day_km('00000000-0000-0000-0000-00000000000b','2026-01-10 00:00+00','2026-01-11 00:00+00') between 5.4 and 5.7 as ok;
insert into attendance (rep_id, work_date, started_at, ended_at)
values ('00000000-0000-0000-0000-00000000000b','2026-01-10','2026-01-10 03:55+00', null)
returning 'no km while on duty', km is null as ok;
update attendance set ended_at = '2026-01-10 04:05:00+00' where rep_id = '00000000-0000-0000-0000-00000000000b' and work_date = '2026-01-10'
returning 'km saved at punch-out (first 5 steps)', km between 2.7 and 2.9 as ok;
update attendance set ended_at = '2026-01-10 05:00:00+00', km = 999 where rep_id = '00000000-0000-0000-0000-00000000000b' and work_date = '2026-01-10'
returning 'km cannot be typed in', km between 5.4 and 5.7 as ok;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select day_km('00000000-0000-0000-0000-00000000000b', now() - interval '1 day', now());   -- expect ERROR permission denied
select refresh_day_km('00000000-0000-0000-0000-00000000000b','2026-01-10');               -- expect ERROR Not allowed
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);   -- manager
select 'manager refresh', refresh_day_km('00000000-0000-0000-0000-00000000000b','2026-01-10') between 5.4 and 5.7 as ok;
select 'live map km', km between 5.4 and 5.7 as ok from rep_trails('2026-01-10') where rep_id = '00000000-0000-0000-0000-00000000000b';
reset role;
-- the punch-in point is stamped just before the punch-in time and still counts
reset role;
insert into location_pings (rep_id, recorded_at, lat, lng, accuracy, source) values
 ('00000000-0000-0000-0000-00000000000b','2026-01-12 03:59:58+00', 18.5, 73.8, 10, 'start'),
 ('00000000-0000-0000-0000-00000000000b','2026-01-12 05:00:00+00', 18.8, 73.8, 10, 'bg');
insert into attendance (rep_id, work_date, started_at, ended_at) values ('00000000-0000-0000-0000-00000000000b','2026-01-12','2026-01-12 04:00:00+00','2026-01-12 05:05:00+00')
returning 'first stretch from the punch-in point counts', km between 33 and 34 as ok;
