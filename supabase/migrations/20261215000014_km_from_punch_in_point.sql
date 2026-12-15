-- The punch-in GPS point is stamped a moment before the punch-in time, so the kilometre count
-- skipped it and started from the next point. When the phone then sent nothing for a while
-- (e.g. the first hour of driving), that whole first stretch was lost. Count from 2 minutes
-- before punch-in, and work out every finished day again.

create or replace function public.attendance_km() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ended_at is null then
    new.km := null;
  else
    new.km := public.day_km(new.rep_id, new.started_at - interval '2 minutes', new.ended_at);
  end if;
  return new;
end $$;
revoke execute on function public.attendance_km() from public, anon, authenticated;

update public.attendance set ended_at = ended_at where ended_at is not null;
