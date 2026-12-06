\set ON_ERROR_STOP 0
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','abhi@x.com','{"name":"Abhi"}'),
 ('00000000-0000-0000-0000-00000000000b','9800000001@rep.onlytruth.app',jsonb_build_object('name','Rahul','phone','9800000001','distributor_id',(select id from distributors where name like 'Shree%'))),
 ('00000000-0000-0000-0000-00000000000c','9800000002@rep.onlytruth.app','{"name":"Pooja","phone":"9800000002"}');
update profiles set role='manager' where id='00000000-0000-0000-0000-00000000000a';
insert into beats(id,name,rep_id,days) values ('10000000-0000-0000-0000-000000000001','Kothrud','00000000-0000-0000-0000-00000000000b','{1,3,5}'),('10000000-0000-0000-0000-000000000002','Baner','00000000-0000-0000-0000-00000000000c','{2,4,6}');
insert into retailers(id,name,owner_name,phone,outlet_type,beat_id,address,pincode,lat,lng,status) values
 ('20000000-0000-0000-0000-000000000001','Balaji Stores','Suresh','9811111111','Kirana','10000000-0000-0000-0000-000000000001','Lane 1','411038',18.5074,73.8077,'active'),
 ('20000000-0000-0000-0000-000000000002','Om Sai','Ganesh','9822222222','Kirana','10000000-0000-0000-0000-000000000002','Lane 2','411045',18.559,73.7868,'active');
select name, role, distributor_id is not null as has_dist from profiles order by name;

-- act as Rahul
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select 'rep sees retailers', count(*) from retailers;
select 'rep sees profiles', count(*) from profiles;
insert into retailers(name,owner_name,phone,outlet_type,beat_id,address,pincode,lat,lng,status) values ('New Shop','Ravi','9833333333','Kirana','10000000-0000-0000-0000-000000000001','Lane 3','411038',18.5,73.8,'active') returning name,status,created_by;
insert into retailers(name,owner_name,phone,outlet_type,beat_id,address,pincode,lat,lng) values ('Wrong Beat','Ravi','9844444444','Kirana','10000000-0000-0000-0000-000000000002','Lane 3','411038',18.5,73.8);
insert into retailers(name,owner_name,phone,outlet_type,beat_id,address,pincode,lat,lng) values ('Dup','Ravi','9811111111','Kirana','10000000-0000-0000-0000-000000000001','Lane 3','411038',18.5,73.8);
insert into attendance(work_date,started_at,start_lat,start_lng) values (current_date, now(), 18.5,73.8) returning rep_id is not null;
insert into location_pings(recorded_at,lat,lng) values (now(),18.5,73.8),(now()+interval '2 min',18.501,73.801);
insert into visits(id,retailer_id,work_date,checkin_at,lat,lng) values ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',current_date,now(),18.5080,73.8077) returning distance_m, outside_geofence;
select (submit_order(jsonb_build_object('id','40000000-0000-0000-0000-000000000001','retailer_id','20000000-0000-0000-0000-000000000001','visit_id','30000000-0000-0000-0000-000000000001','note','deliver tmrw','items',jsonb_build_array(jsonb_build_object('product_id',(select id from products where sku='RM-LPP-80J'),'qty',24),jsonb_build_object('product_id',(select id from products where sku='MK-GRN-200'),'qty',6))))).order_no;
select order_no, subtotal, tax, total, distributor_id is not null from orders;
select (submit_order(jsonb_build_object('id','40000000-0000-0000-0000-000000000001','retailer_id','20000000-0000-0000-0000-000000000001','items','[]'::jsonb))).total as idempotent_total;
select submit_order(jsonb_build_object('id','40000000-0000-0000-0000-000000000002','retailer_id','20000000-0000-0000-0000-000000000002','items',jsonb_build_array(jsonb_build_object('product_id',(select id from products limit 1),'qty',1))));
update visits set checkout_at=now(), outcome='order', order_id='40000000-0000-0000-0000-000000000001' where id='30000000-0000-0000-0000-000000000001';
update orders set status='delivered'; select 'rep order status', status from orders;
insert into orders(id,rep_id,retailer_id,order_date,placed_at) values (gen_random_uuid(),auth.uid(),'20000000-0000-0000-0000-000000000001',current_date,now());
update products set ptr=1; select 'ptr after rep update', ptr from products where sku='RM-LPP-80J';
select 'items visible', count(*) from order_items;
-- act as Pooja
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select 'pooja sees orders', count(*) from orders; select 'pooja sees retailers', count(*) from retailers; select 'pooja pings', count(*) from location_pings;
-- manager
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select 'mgr retailers', count(*) from retailers; select 'mgr pings', count(*) from location_pings;
update retailers set status='active' where name='New Shop' returning status, decided_by is not null;
update orders set status='accepted' returning status;
select status from order_status_history order by id;
insert into storage.objects(bucket_id,name) values ('photos','00000000-0000-0000-0000-00000000000a/x.jpg') returning name;
