-- After 20261205000004: signed-out visitors can't run helper or trigger functions; signed-in users still can use the rule helpers.
select 'anon is_manager' as check, has_function_privilege('anon', 'public.is_manager()', 'execute') as allowed;          -- expect f
select 'anon handle_new_user', has_function_privilege('anon', 'public.handle_new_user()', 'execute');                   -- expect f
select 'authenticated retailers_guard', has_function_privilege('authenticated', 'public.retailers_guard()', 'execute'); -- expect f
select 'authenticated is_manager', has_function_privilege('authenticated', 'public.is_manager()', 'execute');           -- expect t
select 'authenticated submit_order', has_function_privilege('authenticated', 'public.submit_order(jsonb)', 'execute');  -- expect t
-- After 20261205000005: the dashboard's server account can read and write tables.
select 'service_role profiles select', has_table_privilege('service_role', 'public.profiles', 'select');   -- expect t
select 'service_role profiles update', has_table_privilege('service_role', 'public.profiles', 'update');   -- expect t
select 'anon profiles select', has_table_privilege('anon', 'public.profiles', 'select');                   -- expect f
