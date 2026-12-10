-- Run after 80_day_km.sql: Pooja is a sales manager, Rahul reports to her, Amit doesn't.
\set ON_ERROR_STOP 0
reset role;
insert into auth.users(id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000e','9800000005@rep.onlytruth.app','{"name":"Amit","phone":"9800000005"}');
insert into beats(id,name,rep_id,days) values ('10000000-0000-0000-0000-0000000000d1','Amit route','00000000-0000-0000-0000-00000000000e','{}');
insert into retailers(id,name,beat_id,status) values ('20000000-0000-0000-0000-0000000000d1','Amit shop','10000000-0000-0000-0000-0000000000d1','active');
insert into orders(id,rep_id,retailer_id,order_date,placed_at,total) values ('40000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-00000000000e','20000000-0000-0000-0000-0000000000d1',current_date,now(),100);
insert into retailers(id,name,beat_id,status,created_by) values
 ('20000000-0000-0000-0000-0000000000e1','Rahul new shop','10000000-0000-0000-0000-000000000001','pending','00000000-0000-0000-0000-00000000000b'),
 ('20000000-0000-0000-0000-0000000000e2','Pooja new shop','10000000-0000-0000-0000-000000000002','pending','00000000-0000-0000-0000-00000000000c');
update profiles set reports_to = '00000000-0000-0000-0000-00000000000c' where id = '00000000-0000-0000-0000-00000000000b';
update profiles set reports_to = '00000000-0000-0000-0000-00000000000b' where id = '00000000-0000-0000-0000-00000000000b';  -- expect ERROR profiles_not_own_manager

set role authenticated;
-- Pooja is not a sales manager yet: sees only her own things
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select 'not yet a lead: no team orders', count(*) = 0 as ok from orders where rep_id = '00000000-0000-0000-0000-00000000000b';
reset role;
update profiles set team_lead = true where id = '00000000-0000-0000-0000-00000000000c';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select 'lead sees team orders', count(*) > 0 as ok from orders where rep_id = '00000000-0000-0000-0000-00000000000b';
select 'lead sees team order items', count(*) > 0 as ok from order_items i join orders o on o.id = i.order_id where o.rep_id = '00000000-0000-0000-0000-00000000000b';
select 'lead sees team visits, pings, attendance', (select count(*) from visits where rep_id = '00000000-0000-0000-0000-00000000000b') > 0 and (select count(*) from location_pings where rep_id = '00000000-0000-0000-0000-00000000000b') > 0 and (select count(*) from attendance where rep_id = '00000000-0000-0000-0000-00000000000b') > 0 as ok;
select 'lead sees self + team profiles only', count(*) = 2 and bool_and(id in ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c')) as ok from profiles;
select 'lead does not see others', (select count(*) from orders where rep_id = '00000000-0000-0000-0000-00000000000e') = 0 and (select count(*) from retailers where id = '20000000-0000-0000-0000-0000000000d1') = 0 as ok;
select 'lead live map has team', count(*) filter (where rep_id = '00000000-0000-0000-0000-00000000000b') = 1 and count(*) filter (where rep_id = '00000000-0000-0000-0000-00000000000e') = 0 as ok from rep_trails('2026-01-10');
update retailers set status = 'active', name = 'Renamed' where id = '20000000-0000-0000-0000-0000000000e1' returning 'lead approves team outlet; other edits ignored', status = 'active' and name = 'Rahul new shop' and decided_by = auth.uid() as ok;
update retailers set status = 'active' where id = '20000000-0000-0000-0000-0000000000e2' returning 'lead cannot approve own outlet (no row)', true;
update retailers set status = 'rejected' where id = '20000000-0000-0000-0000-0000000000d1' returning 'lead cannot touch other teams (no row)', true;
update orders set status = 'dispatched', total = 1 where rep_id = '00000000-0000-0000-0000-00000000000b' and status <> 'cancelled' returning 'lead updates team order status only', status = 'dispatched' and total > 1 as ok;
select 'status change logged by lead', changed_by = auth.uid() as ok from order_status_history where status = 'dispatched' limit 1;
update orders set status = 'cancelled' where rep_id = '00000000-0000-0000-0000-00000000000e' returning 'lead cannot touch other orders (no row)', true;
update products set ptr = 1 returning 'lead cannot edit catalog (no row)', true;
update profiles set team_lead = true where id = '00000000-0000-0000-0000-00000000000b' returning 'lead cannot change team (no row)', true;
select 'lead refreshes team km', refresh_day_km('00000000-0000-0000-0000-00000000000b','2026-01-10') between 5.4 and 5.7 as ok;
select refresh_day_km('00000000-0000-0000-0000-00000000000e', current_date);   -- expect ERROR Not allowed
-- Rahul (reports to Pooja, not a lead) can't see Pooja's things
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select 'rep does not see his manager', (select count(*) from profiles where id = '00000000-0000-0000-0000-00000000000c') = 0 and (select count(*) from retailers where id = '20000000-0000-0000-0000-0000000000e2') = 0 as ok;
update orders set status = 'delivered' where rep_id = auth.uid() returning 'rep still cannot change order status (no row)', true;
-- manager still edits everything
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
update retailers set name = 'Rahul shop (fixed)' where id = '20000000-0000-0000-0000-0000000000e1' returning 'manager edits freely', name = 'Rahul shop (fixed)' as ok;
reset role;
