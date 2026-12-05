set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select rep_id, points, km, ping_count from rep_trails(public.ist_date(now()));
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select 'rep calling rep_trails', count(*) from rep_trails(public.ist_date(now()));
