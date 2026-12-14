-- Run after 95_regional_managers.sql: weekly targets and delivered-sales achievement.
\set ON_ERROR_STOP 0
reset role;
\set wk '(current_date - (extract(isodow from current_date)::int - 1))'
delete from targets;
insert into targets (rep_id, week_start, product_id, cases) values
 ('00000000-0000-0000-0000-00000000000b', :wk, (select id from products where sku='RM-LPP-80J'), 2),
 ('00000000-0000-0000-0000-00000000000c', :wk, (select id from products where sku='MK-GRN-200'), 1);
insert into targets (rep_id, week_start, value) values ('00000000-0000-0000-0000-00000000000b', :wk, 5000);
insert into targets (rep_id, week_start, value) values ('00000000-0000-0000-0000-00000000000b', :wk + 1, 5000);  -- expect ERROR check (not a Monday)
insert into targets (rep_id, week_start, value) values ('00000000-0000-0000-0000-00000000000b', :wk, 6000);     -- expect ERROR duplicate total
-- one of Rahul's orders this week is delivered, the rest are not
update orders set order_date = :wk, status = 'placed' where rep_id = '00000000-0000-0000-0000-00000000000b';
update orders set status = 'delivered' where id = (select id from orders where rep_id = '00000000-0000-0000-0000-00000000000b' order by placed_at limit 1);

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select 'rep sees only his own progress', bool_and(rep_id = auth.uid()) and count(*) > 0 as ok from target_progress(current_date);
select 'rep SKU target value = cases x case size x price', target_value = round(2 * p.case_size * p.ptr, 2) as ok
  from target_progress(current_date) t join products p on p.id = t.product_id where p.sku = 'RM-LPP-80J';
select 'only delivered orders count', (select achieved_value from target_progress(current_date) where product_id is null)
  = (select coalesce(sum(i.line_total),0) from orders o join order_items i on i.order_id=o.id where o.rep_id = auth.uid() and o.status='delivered') as ok;
select 'total target row', target_value = 5000 as ok from target_progress(current_date) where product_id is null;
select 'any day of the week works', (select count(*) from target_progress(current_date + 3 - (extract(isodow from current_date)::int - 1))) = (select count(*) from target_progress(current_date)) as ok;
insert into targets (rep_id, week_start, value) values (auth.uid(), current_date - (extract(isodow from current_date)::int + 6), 1);   -- expect ERROR row-level security
update targets set cases = 99 returning 'rep cannot change targets (no row)', true;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);   -- Pooja, sales manager over Rahul
select 'sales manager sees self and team', count(distinct rep_id) = 2 as ok from target_progress(current_date);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);   -- manager
select 'manager sees everyone with targets or sales', count(distinct rep_id) >= 2 as ok from target_progress(current_date);
insert into targets (rep_id, week_start, value) values ('00000000-0000-0000-0000-00000000000c', current_date - (extract(isodow from current_date)::int - 1), 2500)
returning 'manager sets targets', true;
reset role;
-- saving and copying
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select set_targets('[]'::jsonb);   -- expect ERROR Not allowed
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select 'save replaces and removes', set_targets(jsonb_build_array(
  jsonb_build_object('rep_id','00000000-0000-0000-0000-00000000000b','week_start',(current_date - (extract(isodow from current_date)::int - 1))::text,'product_id',(select id from products where sku='RM-LPP-80J')::text,'cases',7),
  jsonb_build_object('rep_id','00000000-0000-0000-0000-00000000000b','week_start',(current_date - (extract(isodow from current_date)::int - 1))::text,'value',null)
)) = 2 as ok;
select 'saved cases replaced, total removed', (select cases from targets t join products p on p.id=t.product_id where p.sku='RM-LPP-80J' and t.rep_id='00000000-0000-0000-0000-00000000000b') = 7
  and not exists (select 1 from targets where rep_id='00000000-0000-0000-0000-00000000000b' and product_id is null) as ok;
select 'copy to next week', copy_targets((current_date - (extract(isodow from current_date)::int - 1)), (current_date - (extract(isodow from current_date)::int - 1)) + 7) > 0 as ok;
select 'copy skips people who already have targets', copy_targets((current_date - (extract(isodow from current_date)::int - 1)), (current_date - (extract(isodow from current_date)::int - 1)) + 7) = 0 as ok;
reset role;
