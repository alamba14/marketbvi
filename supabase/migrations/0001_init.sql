-- MarketBVI v1 — core schema for flow 1 (Order). Later flows add new migrations.
-- Mirrors src/domain/types.ts. Money in numeric(12,2), USD. Dates are Tortola local.

-- gen_random_uuid() is built into Postgres 13+ (Supabase runs 15+): no extension needed.

-- ── Customers ────────────────────────────────────────────────────────────────
create table properties (
  id            text primary key,
  name          text not null,
  kind          text not null check (kind in ('hotel','restaurant','beach_bar','caterer')),
  area          text not null check (area in ('north_sound','valley')),
  delivery_point text not null check (delivery_point in ('gun_creek','spanish_town_collect')),
  barge_days    smallint[] not null default '{}',   -- 0 = Sunday
  status        text not null default 'pending' check (status in ('pending','active','paused')),
  created_at    timestamptz not null default now()
);

-- ── Vendors and catalog ──────────────────────────────────────────────────────
create table vendors (
  id            text primary key,
  name          text not null,
  short         text not null,
  drop_points   text[] not null,                    -- speedys_road_town, trellis_bay_barge
  delivery_days smallint[] not null,
  minimum_order numeric(12,2) not null default 0,
  phone         text,
  created_at    timestamptz not null default now()
);

create table products (
  id            text primary key,
  vendor_id     text not null references vendors(id),
  name          text not null,
  sku           text not null,
  category      text not null,
  pack          text not null,
  unit          text not null,
  price         numeric(12,2) not null check (price >= 0),
  catch_weight  boolean not null default false,
  heavy         boolean not null default false,
  availability  text not null default 'in' check (availability in ('in','low','out')),
  updated_at    timestamptz not null default now(),
  unique (vendor_id, sku)
);

-- ── People ───────────────────────────────────────────────────────────────────
create table memberships (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  property_id text references properties(id),
  vendor_id   text references vendors(id),
  role        text not null check (role in ('chef','purchasing','accounts','owner','receiver','vendor_admin','vendor_staff','order_desk','account_manager','driver','admin')),
  departments text[] not null default '{}',
  created_at  timestamptz not null default now(),
  -- buyer roles belong to a property, vendor roles to a vendor, MarketBVI roles to neither
  check (
    (role in ('chef','purchasing','accounts','owner','receiver') and property_id is not null and vendor_id is null) or
    (role in ('vendor_admin','vendor_staff') and vendor_id is not null and property_id is null) or
    (role in ('order_desk','account_manager','driver','admin') and property_id is null and vendor_id is null)
  )
);
create unique index memberships_unique on memberships (user_id, role, coalesce(property_id, ''), coalesce(vendor_id, ''));
create index memberships_user on memberships (user_id);

-- ── Orders ───────────────────────────────────────────────────────────────────
create sequence order_no start 3001;

create table orders (
  id             text primary key default ('MB-' || nextval('order_no')),
  property_id    text not null references properties(id),
  placed_by      text not null,                       -- display name, as shown in the thread
  placed_by_user uuid references auth.users(id),
  placed_at      timestamptz not null default now(),
  requested_date date not null,
  status         text not null default 'ordered',
  estimated_charges jsonb not null default '[]'
);

create table vendor_orders (
  id           text primary key,                     -- MB-3001-RW
  order_id     text not null references orders(id) on delete cascade,
  vendor_id    text not null references vendors(id),
  property_id  text not null references properties(id),
  status       text not null default 'sent',
  delivery_date date not null,
  route        text not null check (route in ('speedys_gun_creek','speedys_spanish_town','barge')),
  drop_point   text not null,
  drop_by      time not null,
  sailing      time,
  eta          time not null,
  arrives_at   text not null,                     -- "Gun Creek", "Spanish Town ferry dock", "your dock"
  goods        numeric(12,2) not null default 0,  -- planned goods value at ordering
  est_boxes    int not null,
  est_heavy_boxes int not null default 0,
  boxes_packed int,
  note         text not null default '',
  planner_note text,
  confirm_by   timestamptz not null
);

create table order_lines (
  id            text primary key,
  vendor_order_id text not null references vendor_orders(id) on delete cascade,
  product_id    text not null references products(id),
  name          text not null,
  pack          text not null,
  unit          text not null,
  qty_ordered   numeric(10,2) not null check (qty_ordered > 0),
  qty_confirmed numeric(10,2),
  price         numeric(12,2) not null                -- locks at vendor confirmation
);

create table order_events (
  id          bigint generated always as identity primary key,
  order_id    text not null references orders(id) on delete cascade,
  at          timestamptz not null default now(),
  who         text not null,
  on_behalf_of text,
  text        text not null
);

-- ── Settings (fees are data, not code) ──────────────────────────────────────
create table fee_settings (
  id             bigint generated always as identity primary key,
  key            text not null,                       -- service_rate, gun_creek_base …
  value          numeric(12,4) not null,
  property_id    text references properties(id),      -- null = default; set = account override
  effective_from date not null default current_date
);

-- ── Row level security (policies filled in when auth lands) ─────────────────
alter table properties    enable row level security;
alter table vendors       enable row level security;
alter table products      enable row level security;
alter table memberships   enable row level security;
alter table orders        enable row level security;
alter table vendor_orders enable row level security;
alter table order_lines   enable row level security;
alter table order_events  enable row level security;
alter table fee_settings  enable row level security;

-- Buyers see their own property's orders; vendors see only their own vendor orders.
create policy buyer_orders on orders for select using (
  exists (select 1 from memberships m where m.user_id = auth.uid() and m.property_id = orders.property_id)
);
create policy vendor_vendor_orders on vendor_orders for select using (
  exists (select 1 from memberships m where m.user_id = auth.uid() and m.vendor_id = vendor_orders.vendor_id)
  or exists (select 1 from memberships m where m.user_id = auth.uid() and m.property_id = vendor_orders.property_id)
);
create policy catalog_read on products for select using (auth.role() = 'authenticated');
create policy vendors_read on vendors for select using (auth.role() = 'authenticated');
