-- Run after 10_security_and_orders.sql: an imported outlet with no location, its own distributor.
\set ON_ERROR_STOP 0
reset role;
insert into distributors (id, name, code) values ('50000000-0000-0000-0000-000000000001','Imported Dist','D-77');
insert into retailers (id, name, outlet_code, area, zone, beat_id, distributor_id, status, phone, gstin)
values ('20000000-0000-0000-0000-0000000000aa','OUT-1001','OUT-1001','Kothrud','West','10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','active',null,null)
returning 'imported outlet (no owner/address/gps)', lat is null;
insert into retailers (name, outlet_code, beat_id, status) values ('dup','out-1001','10000000-0000-0000-0000-000000000001','active');   -- expect ERROR duplicate code
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);   -- Rahul (owns beat …01)
insert into visits(id,retailer_id,work_date,checkin_at,lat,lng) values ('30000000-0000-0000-0000-0000000000aa','20000000-0000-0000-0000-0000000000aa',current_date,now(),18.5101,73.8101)
returning 'first check-in', distance_m, outside_geofence;
select 'outlet pinned', lat, lng from retailers where id='20000000-0000-0000-0000-0000000000aa';   -- expect 18.5101, 73.8101
insert into visits(id,retailer_id,work_date,checkin_at,lat,lng) values ('30000000-0000-0000-0000-0000000000ab','20000000-0000-0000-0000-0000000000aa',current_date,now(),18.5201,73.8101)
returning 'second check-in ~1.1 km away', distance_m, outside_geofence;               -- expect ~1112, t
select 'order goes to outlet distributor', (submit_order(jsonb_build_object('id','40000000-0000-0000-0000-0000000000aa','retailer_id','20000000-0000-0000-0000-0000000000aa','items',jsonb_build_array(jsonb_build_object('product_id',(select id from products where sku='RM-LPP-80J'),'qty',24))))).distributor_id = '50000000-0000-0000-0000-000000000001' as ok;
