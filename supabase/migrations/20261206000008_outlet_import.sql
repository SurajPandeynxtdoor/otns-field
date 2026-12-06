-- Bulk outlet import from a distributor's outlet list (Area, Zone, DistCode, DistName,
-- Outlet code, Route, Salesman, Mobile number, GST).
-- Such lists have no owner, address or GPS location, so those become optional. An outlet
-- without a location gets one from the first check-in at it.

alter table public.retailers
  add column outlet_code text,
  add column area text,
  add column zone text,
  add column distributor_id uuid references public.distributors (id),
  alter column owner_name drop not null,
  alter column address drop not null,
  alter column pincode drop not null,
  alter column phone drop not null,
  alter column lat drop not null,
  alter column lng drop not null,
  alter column outlet_type set default 'General trade';

create unique index retailers_outlet_code_idx on public.retailers (upper(outlet_code)) where outlet_code is not null;
create index retailers_distributor_idx on public.retailers (distributor_id);

alter table public.distributors add column code text;
create unique index distributors_code_idx on public.distributors (upper(code)) where code is not null;

-- Geofence check on check-in. If the outlet has no saved location yet (imported outlets),
-- this first check-in becomes its location.
create or replace function public.visits_geofence() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lat double precision; v_lng double precision; g integer;
begin
  select lat, lng into v_lat, v_lng from public.retailers where id = new.retailer_id;
  if not found then
    return new;
  end if;
  select geofence_m into g from public.settings limit 1;
  if v_lat is null or v_lng is null then
    update public.retailers set lat = new.lat, lng = new.lng where id = new.retailer_id;
    new.distance_m := 0;
    new.outside_geofence := false;
  else
    new.distance_m := round(public.haversine_m(new.lat, new.lng, v_lat, v_lng));
    new.outside_geofence := new.distance_m > coalesce(g, 100);
  end if;
  return new;
end $$;
revoke execute on function public.visits_geofence() from public, anon, authenticated;

-- Orders go to the outlet's own distributor when the import set one, otherwise (as before)
-- to the distributor of the rep who owns the outlet's beat.
create or replace function public.submit_order(p jsonb) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  it jsonb;
  pr public.products;
  q integer;
  v_retailer public.retailers;
  v_dist uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;

  select * into o from public.orders where id = (p ->> 'id')::uuid;
  if found then
    if o.rep_id <> auth.uid() and not public.is_manager() then raise exception 'Not allowed'; end if;
    return o;
  end if;

  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'Order has no items';
  end if;

  select * into v_retailer from public.retailers where id = (p ->> 'retailer_id')::uuid;
  if not found or v_retailer.status <> 'active' then raise exception 'Outlet is not approved'; end if;
  if not public.is_manager() and v_retailer.beat_id not in (select public.my_beat_ids()) then
    raise exception 'Outlet is not in your beats';
  end if;

  v_dist := v_retailer.distributor_id;
  if v_dist is null then
    select p2.distributor_id into v_dist
    from public.beats b join public.profiles p2 on p2.id = b.rep_id
    where b.id = v_retailer.beat_id;
  end if;
  if v_dist is null then
    select distributor_id into v_dist from public.profiles where id = auth.uid();
  end if;

  insert into public.orders (id, rep_id, retailer_id, distributor_id, visit_id, order_date, placed_at, note)
  values (
    (p ->> 'id')::uuid,
    auth.uid(),
    v_retailer.id,
    v_dist,
    nullif(p ->> 'visit_id', '')::uuid,
    coalesce((p ->> 'order_date')::date, public.ist_date(now())),
    coalesce((p ->> 'placed_at')::timestamptz, now()),
    left(nullif(p ->> 'note', ''), 500)
  )
  returning * into o;

  for it in select * from jsonb_array_elements(p -> 'items') loop
    q := (it ->> 'qty')::integer;
    if q is null or q <= 0 then continue; end if;
    select * into pr from public.products where id = (it ->> 'product_id')::uuid;
    if not found then raise exception 'Unknown product %', it ->> 'product_id'; end if;
    insert into public.order_items (order_id, product_id, product_name, qty, ptr, gst_rate, line_total)
    values (o.id, pr.id, pr.name, q, pr.ptr, pr.gst_rate, round(q * pr.ptr, 2))
    on conflict (order_id, product_id) do update
      set qty = public.order_items.qty + excluded.qty,
          line_total = round((public.order_items.qty + excluded.qty) * excluded.ptr, 2);
  end loop;

  update public.orders set
    subtotal = s.sub,
    tax = s.tax,
    total = s.sub + s.tax
  from (
    select coalesce(sum(line_total), 0) as sub,
           coalesce(round(sum(line_total * gst_rate / 100), 2), 0) as tax
    from public.order_items where order_id = o.id
  ) s
  where id = o.id
  returning * into o;

  if o.subtotal = 0 then raise exception 'Order has no items'; end if;

  insert into public.order_status_history (order_id, status) values (o.id, 'placed');
  return o;
end $$;
revoke execute on function public.submit_order(jsonb) from public, anon;
grant execute on function public.submit_order(jsonb) to authenticated, service_role;
