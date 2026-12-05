-- Run after 10_security_and_orders.sql. Abhi (…0a) is manager, Rahul (…0b) a rep; add an admin (…0d).
\set ON_ERROR_STOP 0
reset role;
insert into auth.users(id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000d','admin@x.com','{"name":"Neha"}');
update profiles set role='admin' where id='00000000-0000-0000-0000-00000000000d';   -- server account: allowed
select 'admin created', role from profiles where id='00000000-0000-0000-0000-00000000000d';

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select 'admin is_manager', is_manager();                                                     -- expect t
update retailers set status='active' where name='New Shop' returning 'admin can approve outlets';
update profiles set name='Rahul S' where id='00000000-0000-0000-0000-00000000000b' returning 'admin can edit rep';
update profiles set role='manager' where id='00000000-0000-0000-0000-00000000000d';          -- expect ERROR roles
update profiles set role='admin' where id='00000000-0000-0000-0000-00000000000b';            -- expect ERROR roles
update profiles set active=false where id='00000000-0000-0000-0000-00000000000a';            -- expect ERROR manager
update profiles set name='X' where id='00000000-0000-0000-0000-00000000000a';                -- expect ERROR manager

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
update profiles set active=false where id='00000000-0000-0000-0000-00000000000d' returning 'manager can switch off admin';
update profiles set role='rep' where id='00000000-0000-0000-0000-00000000000d' returning 'manager can change role';

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
update profiles set role='manager' where id='00000000-0000-0000-0000-00000000000b';          -- rep: 0 rows (RLS)
reset role;
select 'rep role after attempt', role from profiles where id='00000000-0000-0000-0000-00000000000b';  -- expect rep
