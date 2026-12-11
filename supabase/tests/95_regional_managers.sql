-- Run after 90_sales_managers.sql: Amit is a regional manager; Pooja (sales manager, with Rahul
-- under her) reports to him.
\set ON_ERROR_STOP 0
reset role;
select 'existing sales manager got the level', tier = 'sales_manager' as ok from profiles where id = '00000000-0000-0000-0000-00000000000c';
update profiles set tier = 'regional_manager' where id = '00000000-0000-0000-0000-00000000000e'
returning 'regional manager is a lead', team_lead as ok;
update profiles set reports_to = '00000000-0000-0000-0000-00000000000e' where id = '00000000-0000-0000-0000-00000000000c';
update profiles set reports_to = '00000000-0000-0000-0000-00000000000b' where id = '00000000-0000-0000-0000-00000000000e';   -- expect ERROR report to someone who reports to him
update profiles set team_lead = false where id = '00000000-0000-0000-0000-00000000000b' returning 'team_lead alone still works', tier = 'rep' as ok;

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000e',false);
select 'RM sees sales manager and her rep', count(*) filter (where id = '00000000-0000-0000-0000-00000000000c') = 1 and count(*) filter (where id = '00000000-0000-0000-0000-00000000000b') = 1 as ok from profiles;
select 'RM sees two levels down orders', count(*) > 0 as ok from orders where rep_id = '00000000-0000-0000-0000-00000000000b';
select 'RM sees the manager''s outlets', count(*) = 1 as ok from retailers where id = '20000000-0000-0000-0000-0000000000e2';
update retailers set status = 'active' where id = '20000000-0000-0000-0000-0000000000e2' returning 'RM approves sales manager''s outlet', status = 'active' as ok;
select 'RM live map', count(*) filter (where rep_id = '00000000-0000-0000-0000-00000000000b') = 1 as ok from rep_trails('2026-01-10');
-- Pooja still sees only Rahul, not her boss
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select 'SM does not see her RM', count(*) = 0 as ok from profiles where id = '00000000-0000-0000-0000-00000000000e';
reset role;
update profiles set tier = 'rep' where id = '00000000-0000-0000-0000-00000000000e';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000e',false);
select 'demoted RM sees nobody', count(*) = 0 as ok from profiles where id <> auth.uid();
reset role;
