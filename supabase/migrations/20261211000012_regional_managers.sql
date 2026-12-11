-- Three levels of field staff: sales rep → sales manager → regional manager.
-- A rep reports to a sales manager (or straight to a regional manager); a sales manager reports
-- to a regional manager. Everyone uses the app and is tracked. A sales manager or regional
-- manager also signs in to the dashboard and sees everyone below him, however many levels
-- down, and can approve their outlets and update their orders.

alter table public.profiles add column tier text not null default 'rep'
  check (tier in ('rep', 'sales_manager', 'regional_manager'));
update public.profiles set tier = 'sales_manager' where team_lead and tier = 'rep';

-- team_lead stays (older code and the security rules read it) and simply follows the level.
create function public.profiles_tier_sync() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.team_lead is distinct from old.team_lead and new.tier is not distinct from old.tier then
    -- something set only team_lead: turn it into a level
    new.tier := case when new.team_lead then case when old.tier = 'rep' then 'sales_manager' else old.tier end else 'rep' end;
  end if;
  if new.role <> 'rep' then new.tier := 'rep'; end if;
  new.team_lead := new.tier <> 'rep';
  return new;
end $$;
create trigger profiles_tier_sync before insert or update on public.profiles
  for each row execute function public.profiles_tier_sync();

-- Nobody can end up reporting to himself through a chain (A → B → A).
create function public.profiles_no_loop() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reports_to is not null and exists (
    with recursive up(id) as (
      select new.reports_to
      union
      select p.reports_to from public.profiles p join up on p.id = up.id where p.reports_to is not null
    )
    select 1 from up where id = new.id
  ) then
    raise exception 'This would make % report to someone who reports to him', new.name;
  end if;
  return new;
end $$;
revoke execute on function public.profiles_no_loop() from public, anon, authenticated;
create trigger profiles_no_loop before insert or update of reports_to on public.profiles
  for each row execute function public.profiles_no_loop();

-- Everyone below the signed-in sales manager or regional manager, any number of levels down.
create or replace function public.my_team_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  with recursive t(id) as (
    select p.id from public.profiles p where p.reports_to = auth.uid()
    union
    select p.id from public.profiles p join t on p.reports_to = t.id
  )
  select id from t where public.is_team_lead()
$$;
revoke execute on function public.my_team_ids() from public, anon;
grant execute on function public.my_team_ids() to authenticated;
