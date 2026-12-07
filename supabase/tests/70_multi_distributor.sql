-- Run after 60_outlet_import.sql: one salesman, routes under two distributors.
\set ON_ERROR_STOP 0
reset role;
insert into distributors (id, name, code) values ('50000000-0000-0000-0000-000000000002','Town B Dist','D-88');
insert into beats (id, name, rep_id, days, distributor_id)
values ('10000000-0000-0000-0000-0000000000b2','Town B route','00000000-0000-0000-0000-00000000000b','{}','50000000-0000-0000-0000-000000000002');
insert into retailers (id, name, beat_id, status) values ('20000000-0000-0000-0000-0000000000b2','Town B shop','10000000-0000-0000-0000-0000000000b2','active')
returning 'outlet without distributor takes route distributor', distributor_id = '50000000-0000-0000-0000-000000000002' as ok;
update retailers set distributor_id = null where id = '20000000-0000-0000-0000-0000000000b2';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);   -- Rahul owns both routes
select 'order goes to route distributor', (submit_order(jsonb_build_object('id','40000000-0000-0000-0000-0000000000b2','retailer_id','20000000-0000-0000-0000-0000000000b2','items',jsonb_build_array(jsonb_build_object('product_id',(select id from products where sku='RM-LPP-80J'),'qty',6))))).distributor_id = '50000000-0000-0000-0000-000000000002' as ok;
select 'order on imported outlet still goes to its own distributor', distributor_id = '50000000-0000-0000-0000-000000000001' as ok from orders where id = '40000000-0000-0000-0000-0000000000aa';
reset role;
