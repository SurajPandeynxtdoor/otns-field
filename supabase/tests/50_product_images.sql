-- Run after 10_security_and_orders.sql. Only managers/admins may upload product photos.
\set ON_ERROR_STOP 0
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);   -- rep
insert into storage.objects(bucket_id,name) values ('products','RM-LPP-80J-1.jpg');           -- expect ERROR (RLS)
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);   -- manager
insert into storage.objects(bucket_id,name) values ('products','RM-LPP-80J-1.jpg') returning 'manager uploaded';
update products set image_path='RM-LPP-80J-1.jpg' where sku='RM-LPP-80J' returning 'manager set image_path';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);   -- rep
select 'rep sees image_path', image_path from products where sku='RM-LPP-80J';
update products set image_path=null where sku='RM-LPP-80J';                                 -- rep: 0 rows
reset role;
select 'image_path after rep attempt', image_path from products where sku='RM-LPP-80J';    -- expect RM-LPP-80J-1.jpg
