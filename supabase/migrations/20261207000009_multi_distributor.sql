-- One salesman can work for several distributors (towns). Each route (beat) now belongs to a
-- distributor, so a salesman's distributors are the distributors of his routes.
-- Orders go to: the outlet's own distributor, else its route's distributor, else (as before)
-- the main distributor of the salesman who owns the route, else the ordering salesman's.

alter table public.beats add column distributor_id uuid references public.distributors (id);
create index beats_distributor_idx on public.beats (distributor_id);

-- Fill in existing routes: the distributor most of the route's outlets use, else the
-- route owner's main distributor.
update public.beats b set distributor_id = coalesce(
  (select r.distributor_id from public.retailers r
    where r.beat_id = b.id and r.distributor_id is not null
    group by r.distributor_id order by count(*) desc limit 1),
  (select p.distributor_id from public.profiles p where p.id = b.rep_id)
)
where b.distributor_id is null;

-- An outlet added without a distributor (for example by a salesman in the app) takes its
-- route's distributor.
create or replace function public.retailers_default_distributor() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.distributor_id is null then
    select distributor_id into new.distributor_id from public.beats where id = new.beat_id;
  end if;
  return new;
end $$;
revoke execute on function public.retailers_default_distributor() from public, anon, authenticated;
create trigger retailers_default_distributor before insert on public.retailers
  for each row execute function public.retailers_default_distributor();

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
    select distributor_id into v_dist from public.beats where id = v_retailer.beat_id;
  end if;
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
