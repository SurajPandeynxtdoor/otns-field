-- Weekly targets (week starts Monday, India time).
-- Each person can have, per week:
--   * SKU targets in cases (one row per product), and
--   * one total ₹ target (product_id null, value in ₹ ex-GST).
-- Achievement counts only DELIVERED orders, by the day the order was taken (order_date).
-- A sales manager's / regional manager's figures are his own plus everyone below him; the apps
-- add those up from target_progress(), which returns one row per person they can see.

create table public.targets (
  id uuid primary key default gen_random_uuid(),
  rep_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  product_id uuid references public.products (id) on delete cascade,
  cases numeric(10, 2) check (cases >= 0),
  value numeric(12, 2) check (value >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references public.profiles (id) on delete set null,
  -- an SKU row holds cases; the total row (no product) holds ₹
  check ((product_id is not null and cases is not null and value is null) or (product_id is null and value is not null and cases is null))
);
create unique index targets_one_per_week on public.targets (rep_id, week_start, coalesce(product_id, '00000000-0000-0000-0000-000000000000'));
create index targets_week_idx on public.targets (week_start);

alter table public.targets enable row level security;
create policy targets_read on public.targets for select to authenticated
  using (rep_id = auth.uid() or public.is_manager() or rep_id in (select public.my_team_ids()));
create policy targets_manage on public.targets for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
grant select, insert, update, delete on public.targets to authenticated;
grant all on public.targets to service_role;

-- Targets and delivered sales for one week, per person and product, for everyone the caller
-- may see (runs with the caller's own access rules). product_id null = the person's total:
-- target_value is his total ₹ target, achieved_value all his delivered sales that week.
create function public.target_progress(p_week date)
returns table (rep_id uuid, product_id uuid, target_cases numeric, target_value numeric, achieved_cases numeric, achieved_value numeric)
language sql stable security invoker set search_path = public as $$
  with wk as (select (p_week - (extract(isodow from p_week)::int - 1))::date as d),
  sold as (
    select o.rep_id, i.product_id, sum(i.qty) as pcs, sum(i.line_total) as val
    from public.orders o join public.order_items i on i.order_id = o.id, wk
    where o.status = 'delivered' and o.order_date >= wk.d and o.order_date < wk.d + 7
    group by o.rep_id, i.product_id
  ),
  sku as (
    select coalesce(t.rep_id, s.rep_id) as rep_id, coalesce(t.product_id, s.product_id) as product_id,
           t.cases as target_cases,
           round(t.cases * p.case_size * p.ptr, 2) as target_value,
           round(coalesce(s.pcs, 0)::numeric / p.case_size, 2) as achieved_cases,
           coalesce(s.val, 0) as achieved_value
    from (select t.* from public.targets t, wk where t.week_start = wk.d and t.product_id is not null) t
    full join sold s on s.rep_id = t.rep_id and s.product_id = t.product_id
    join public.products p on p.id = coalesce(t.product_id, s.product_id)
  ),
  people as (
    select rep_id from sku
    union select t.rep_id from public.targets t, wk where t.week_start = wk.d and t.product_id is null
  )
  select rep_id, product_id, target_cases, target_value, achieved_cases, achieved_value from sku
  union all
  select pp.rep_id, null, null,
         (select t.value from public.targets t, wk where t.rep_id = pp.rep_id and t.week_start = wk.d and t.product_id is null),
         null,
         coalesce((select sum(s.val) from sold s where s.rep_id = pp.rep_id), 0)
  from people pp
$$;
revoke execute on function public.target_progress(date) from public, anon;
grant execute on function public.target_progress(date) to authenticated;

-- Save many targets at once (dashboard upload). Each item: rep_id, week_start, and either
-- product_id + cases, or value (the ₹ total). A blank cases/value removes that target.
-- Runs with the caller's access rules, so only the manager and admins can save.
create function public.set_targets(p jsonb) returns integer
language plpgsql security invoker set search_path = public as $$
declare it jsonb; n integer := 0; v_week date; v_prod uuid;
begin
  if not public.is_manager() then raise exception 'Not allowed'; end if;
  for it in select * from jsonb_array_elements(p) loop
    v_week := (it ->> 'week_start')::date;
    v_prod := nullif(it ->> 'product_id', '')::uuid;
    delete from public.targets
    where rep_id = (it ->> 'rep_id')::uuid and week_start = v_week and product_id is not distinct from v_prod;
    if v_prod is not null and nullif(it ->> 'cases', '') is not null then
      insert into public.targets (rep_id, week_start, product_id, cases) values ((it ->> 'rep_id')::uuid, v_week, v_prod, (it ->> 'cases')::numeric);
    elsif v_prod is null and nullif(it ->> 'value', '') is not null then
      insert into public.targets (rep_id, week_start, value) values ((it ->> 'rep_id')::uuid, v_week, (it ->> 'value')::numeric);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.set_targets(jsonb) from public, anon;
grant execute on function public.set_targets(jsonb) to authenticated;

-- Copy one week's targets to another week (only for people who have none there yet, unless
-- p_replace). Manager and admins only.
create function public.copy_targets(p_from date, p_to date, p_replace boolean default false) returns integer
language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  if not public.is_manager() then raise exception 'Not allowed'; end if;
  if extract(isodow from p_from) <> 1 or extract(isodow from p_to) <> 1 then raise exception 'Weeks start on Monday'; end if;
  if p_replace then
    delete from public.targets where week_start = p_to and rep_id in (select rep_id from public.targets where week_start = p_from);
  end if;
  insert into public.targets (rep_id, week_start, product_id, cases, value)
  select t.rep_id, p_to, t.product_id, t.cases, t.value
  from public.targets t
  join public.profiles pr on pr.id = t.rep_id and pr.active
  where t.week_start = p_from
    and not exists (select 1 from public.targets x where x.rep_id = t.rep_id and x.week_start = p_to);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.copy_targets(date, date, boolean) from public, anon;
grant execute on function public.copy_targets(date, date, boolean) to authenticated;
