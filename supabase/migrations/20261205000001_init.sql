-- Only Truth Field: core schema
-- Run order: this file, then 20261205000002_storage.sql. Seed data is in supabase/seed.sql.

create extension if not exists pgcrypto;

-- ---------- types ----------
create type public.user_role as enum ('rep', 'manager', 'admin');
create type public.retailer_status as enum ('pending', 'active', 'rejected');
create type public.order_status as enum ('placed', 'accepted', 'dispatched', 'delivered', 'rejected', 'cancelled');
create type public.visit_outcome as enum ('order', 'no_order');

-- ---------- settings (single row) ----------
create table public.settings (
  id boolean primary key default true check (id),
  geofence_m integer not null default 100 check (geofence_m between 20 and 2000),
  ping_interval_s integer not null default 120 check (ping_interval_s between 30 and 1800),
  updated_at timestamptz not null default now()
);
insert into public.settings default values;

-- ---------- people ----------
create table public.distributors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text,
  phone text,
  gstin text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  phone text unique,
  role public.user_role not null default 'rep',
  distributor_id uuid references public.distributors (id),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- A profile row is created automatically for every new login.
-- name / phone / role / distributor_id come from the user's metadata when the
-- manager dashboard creates a rep. Role from metadata is only honoured for 'rep'
-- so nobody can sign themselves up as a manager.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, phone, role, distributor_id)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(coalesce(new.email, ''), '@', 1), 'User'),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    'rep',
    nullif(new.raw_user_meta_data ->> 'distributor_id', '')::uuid
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- helpers ----------
create function public.my_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('manager', 'admin'), false)
$$;

create function public.haversine_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))
$$;

create function public.ist_date(ts timestamptz) returns date
language sql immutable as $$ select (ts at time zone 'Asia/Kolkata')::date $$;

-- ---------- beats & outlets ----------
create table public.beats (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  rep_id uuid references public.profiles (id) on delete set null,
  -- weekdays this beat runs: 0 = Sunday ... 6 = Saturday
  days smallint[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index beats_rep_idx on public.beats (rep_id);

create function public.my_beat_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from public.beats where rep_id = auth.uid()
$$;

create table public.retailers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 2),
  owner_name text not null,
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  outlet_type text not null,
  beat_id uuid not null references public.beats (id),
  address text not null,
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  gstin text check (gstin is null or gstin = '' or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  status public.retailer_status not null default 'pending',
  photo_path text,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  reject_reason text
);
create unique index retailers_phone_live_idx on public.retailers (phone) where status <> 'rejected';
create index retailers_beat_idx on public.retailers (beat_id);

create function public.retailers_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- reps' new outlets always start as pending (SQL editor / service role inserts are left alone)
    if auth.uid() is not null and not public.is_manager() then
      new.status := 'pending';
      new.created_by := auth.uid();
      new.decided_by := null;
      new.decided_at := null;
    end if;
  elsif new.status is distinct from old.status then
    new.decided_by := auth.uid();
    new.decided_at := now();
  end if;
  if new.gstin = '' then new.gstin := null; end if;
  return new;
end $$;
create trigger retailers_guard before insert or update on public.retailers
  for each row execute function public.retailers_guard();

-- ---------- catalog ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name text not null,
  short_name text not null,
  category text not null default 'Makhana',
  pack_size text not null,
  mrp numeric(10, 2) not null check (mrp >= 0),
  ptr numeric(10, 2) not null check (ptr >= 0),          -- price to retailer, before GST
  gst_rate numeric(5, 2) not null default 5 check (gst_rate >= 0 and gst_rate <= 40),
  case_size integer not null default 1 check (case_size > 0),
  color text not null default '#c8295f',
  active boolean not null default true,
  sort integer not null default 0,
  updated_at timestamptz not null default now()
);

-- ---------- field activity ----------
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  rep_id uuid not null references public.profiles (id) default auth.uid(),
  work_date date not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  start_lat double precision,
  start_lng double precision,
  end_lat double precision,
  end_lng double precision,
  unique (rep_id, work_date)
);

create table public.location_pings (
  id bigint generated always as identity primary key,
  rep_id uuid not null references public.profiles (id) default auth.uid(),
  recorded_at timestamptz not null,
  lat double precision not null,
  lng double precision not null,
  accuracy real,
  mocked boolean not null default false,   -- phone reported a fake-GPS app
  source text not null default 'bg',   -- bg | start | end | checkin
  unique (rep_id, recorded_at)
);
create index location_pings_rep_time_idx on public.location_pings (rep_id, recorded_at desc);

create table public.visits (
  id uuid primary key,                  -- generated on the phone so offline retries are safe
  rep_id uuid not null references public.profiles (id) default auth.uid(),
  retailer_id uuid not null references public.retailers (id),
  work_date date not null,
  checkin_at timestamptz not null,
  checkout_at timestamptz,
  lat double precision not null,
  lng double precision not null,
  accuracy real,
  mocked boolean not null default false,
  distance_m integer,
  outside_geofence boolean not null default false,
  photo_path text,
  outcome public.visit_outcome,
  no_order_reason text,
  order_id uuid,
  created_at timestamptz not null default now()
);
create index visits_date_rep_idx on public.visits (work_date, rep_id);

-- distance from the outlet's saved location is always worked out on the server
create function public.visits_geofence() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; g integer;
begin
  select lat, lng into r from public.retailers where id = new.retailer_id;
  select geofence_m into g from public.settings limit 1;
  if r is not null then
    new.distance_m := round(public.haversine_m(new.lat, new.lng, r.lat, r.lng));
    new.outside_geofence := new.distance_m > coalesce(g, 100);
  end if;
  return new;
end $$;
create trigger visits_geofence before insert or update of lat, lng, retailer_id on public.visits
  for each row execute function public.visits_geofence();

-- ---------- orders ----------
create sequence public.order_no_seq start 1001;

create table public.orders (
  id uuid primary key,                  -- generated on the phone
  order_no text not null unique default (
    'OT' || to_char(now() at time zone 'Asia/Kolkata', 'YYMMDD') || '-' || nextval('public.order_no_seq')
  ),
  rep_id uuid not null references public.profiles (id),
  retailer_id uuid not null references public.retailers (id),
  distributor_id uuid references public.distributors (id),
  visit_id uuid references public.visits (id),
  order_date date not null,
  placed_at timestamptz not null,
  status public.order_status not null default 'placed',
  subtotal numeric(12, 2) not null default 0,
  tax numeric(12, 2) not null default 0,
  total numeric(12, 2) not null default 0,
  note text,
  created_at timestamptz not null default now()
);
create index orders_date_idx on public.orders (order_date desc);
create index orders_rep_idx on public.orders (rep_id, order_date desc);

alter table public.visits
  add constraint visits_order_fk foreign key (order_id) references public.orders (id);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  product_name text not null,
  qty integer not null check (qty > 0),
  ptr numeric(10, 2) not null,
  gst_rate numeric(5, 2) not null,
  line_total numeric(12, 2) not null,
  primary key (order_id, product_id)
);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  status public.order_status not null,
  changed_by uuid references public.profiles (id) default auth.uid(),
  changed_at timestamptz not null default now()
);

create function public.orders_status_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into public.order_status_history (order_id, status) values (new.id, new.status);
  end if;
  return new;
end $$;
create trigger orders_status_log after update of status on public.orders
  for each row execute function public.orders_status_log();

-- The phone sends one call per order. Safe to repeat: a second call with the
-- same id returns the existing order. Prices always come from the current
-- catalog on the server, so a rep can't change them.
create function public.submit_order(p jsonb) returns public.orders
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

  select p2.distributor_id into v_dist
  from public.beats b join public.profiles p2 on p2.id = b.rep_id
  where b.id = v_retailer.beat_id;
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

-- ---------- row level security ----------
alter table public.settings enable row level security;
alter table public.distributors enable row level security;
alter table public.profiles enable row level security;
alter table public.beats enable row level security;
alter table public.retailers enable row level security;
alter table public.products enable row level security;
alter table public.attendance enable row level security;
alter table public.location_pings enable row level security;
alter table public.visits enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;

create policy settings_read on public.settings for select to authenticated using (true);
create policy settings_write on public.settings for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy distributors_read on public.distributors for select to authenticated using (true);
create policy distributors_write on public.distributors for all to authenticated using (public.is_manager()) with check (public.is_manager());

create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_manager());
create policy profiles_write on public.profiles for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy beats_read on public.beats for select to authenticated using (rep_id = auth.uid() or public.is_manager());
create policy beats_write on public.beats for all to authenticated using (public.is_manager()) with check (public.is_manager());

create policy retailers_read on public.retailers for select to authenticated using (
  public.is_manager() or created_by = auth.uid() or beat_id in (select public.my_beat_ids())
);
create policy retailers_insert on public.retailers for insert to authenticated with check (
  public.is_manager() or (created_by = auth.uid() and beat_id in (select public.my_beat_ids()))
);
create policy retailers_manage on public.retailers for update to authenticated using (public.is_manager()) with check (public.is_manager());
create policy retailers_delete on public.retailers for delete to authenticated using (public.is_manager());

create policy products_read on public.products for select to authenticated using (true);
create policy products_write on public.products for all to authenticated using (public.is_manager()) with check (public.is_manager());

create policy attendance_read on public.attendance for select to authenticated using (rep_id = auth.uid() or public.is_manager());
create policy attendance_insert on public.attendance for insert to authenticated with check (rep_id = auth.uid());
create policy attendance_update on public.attendance for update to authenticated using (rep_id = auth.uid()) with check (rep_id = auth.uid());

create policy pings_read on public.location_pings for select to authenticated using (rep_id = auth.uid() or public.is_manager());
create policy pings_insert on public.location_pings for insert to authenticated with check (rep_id = auth.uid());

create policy visits_read on public.visits for select to authenticated using (rep_id = auth.uid() or public.is_manager());
create policy visits_insert on public.visits for insert to authenticated with check (rep_id = auth.uid());
create policy visits_update on public.visits for update to authenticated using (rep_id = auth.uid()) with check (rep_id = auth.uid());

create policy orders_read on public.orders for select to authenticated using (rep_id = auth.uid() or public.is_manager());
create policy orders_manage on public.orders for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy order_items_read on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and (o.rep_id = auth.uid() or public.is_manager()))
);
create policy order_history_read on public.order_status_history for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and (o.rep_id = auth.uid() or public.is_manager()))
);

-- reps can only see their own profile; the trigger functions above run as definer.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.submit_order(jsonb) to authenticated;
revoke execute on function public.submit_order(jsonb) from anon, public;
