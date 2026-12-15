-- Run after 95_regional_managers.sql (before 99): security hardening checks.
\set ON_ERROR_STOP 0
reset role;
-- a login the dashboard didn't make (e.g. public sign-up switched on by mistake)
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values ('00000000-0000-0000-0000-0000000000f1','stranger@x.com','{"name":"Stranger"}','{}');
select 'uninvited login is switched off', active = false as ok from profiles where id = '00000000-0000-0000-0000-0000000000f1';
select 'no truncate for signed-in users', not has_table_privilege('authenticated','public.orders','truncate') as ok;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',false);
select 'stranger sees no catalog, distributors or settings', (select count(*) from products) = 0 and (select count(*) from distributors) = 0 and (select count(*) from settings) = 0 as ok;
insert into location_pings (rep_id, recorded_at, lat, lng) values (auth.uid(), now(), 1, 1);   -- expect ERROR row-level security
insert into attendance (rep_id, work_date, started_at) values (auth.uid(), ist_date(now()), now());   -- expect ERROR row-level security

-- Rahul: visits
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
insert into visits (id, retailer_id, work_date, checkin_at, lat, lng)
values ('60000000-0000-0000-0000-000000000099', '20000000-0000-0000-0000-0000000000d1', ist_date(now()), now(), 18.5, 73.8);   -- expect ERROR row-level security (not his outlet)
insert into visits (id, retailer_id, work_date, checkin_at, lat, lng)
values ('60000000-0000-0000-0000-000000000098', '20000000-0000-0000-0000-000000000001', ist_date(now()), now() - interval '30 days', 18.5, 73.8);   -- expect ERROR Check-in time is not valid
insert into visits (id, retailer_id, work_date, checkin_at, lat, lng, mocked)
values ('60000000-0000-0000-0000-000000000097', '20000000-0000-0000-0000-000000000001', ist_date(now()), now(), 18.9, 73.8, true)
returning 'rep checks in at his outlet', true;
update visits set mocked = false, outside_geofence = false, distance_m = 0, lat = 18.5, checkout_at = now(), outcome = 'no_order', no_order_reason = 'Shop closed'
where id = '60000000-0000-0000-0000-000000000097'
returning 'check-out saved, fake-GPS flag and place kept', mocked and lat = 18.9 and outcome = 'no_order' and checkout_at is not null as ok;

-- Rahul: attendance
delete from attendance where rep_id = auth.uid() and work_date = ist_date(now());   -- (no delete right: no row)
reset role;
delete from attendance where rep_id = '00000000-0000-0000-0000-00000000000b' and work_date in (ist_date(now()), ist_date(now() - interval '20 days'));
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
insert into attendance (rep_id, work_date, started_at) values (auth.uid(), ist_date(now() - interval '20 days'), now() - interval '20 days');   -- expect ERROR Punch-in time is not valid
insert into attendance (rep_id, work_date, started_at, start_lat, start_lng) values (auth.uid(), ist_date(now()), now() - interval '1 hour', 18.5, 73.8)
returning 'punch in now', true;
update attendance set started_at = now() - interval '5 hours', start_lat = 1 where rep_id = auth.uid() and work_date = ist_date(now())
returning 'punch-in time and place cannot be changed', started_at > now() - interval '2 hours' and start_lat = 18.5 as ok;
update attendance set ended_at = now() + interval '3 hours' where rep_id = auth.uid() and work_date = ist_date(now());   -- expect ERROR Punch-out time is not valid
update attendance set ended_at = now(), end_lat = 18.6, end_lng = 73.8 where rep_id = auth.uid() and work_date = ist_date(now())
returning 'punch out', ended_at is not null as ok;
update attendance set ended_at = now() + interval '5 minutes', end_lat = 1 where rep_id = auth.uid() and work_date = ist_date(now())
returning 'punch-out can be set only once', end_lat = 18.6 as ok;

-- GPS points far off in time are dropped, not refused
insert into location_pings (rep_id, recorded_at, lat, lng) values (auth.uid(), now() - interval '30 days', 1, 1), (auth.uid(), now() + interval '1 day', 1, 1), (auth.uid(), now() - interval '1 minute', 18.5, 73.8);
select 'old and future points dropped', (select count(*) from location_pings where rep_id = auth.uid() and lat = 1) = 0 as ok;
reset role;
