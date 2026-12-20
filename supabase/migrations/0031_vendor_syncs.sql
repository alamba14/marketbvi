-- 0031 (founder 20/12): a vendor's products follow their own system automatically, every morning.
-- One row per vendor: where to read (their Shopify shop, or a spreadsheet link), the last run, and the changes
-- that wait for the vendor's OK (price moves over 20%, products no longer in their system).
create table if not exists vendor_syncs (
  vendor_id    text primary key references vendors (id) on delete cascade,
  kind         text not null check (kind in ('shopify', 'sheet')),
  url          text not null,
  enabled      boolean not null default true,
  last_run_at  timestamptz,
  last_status  text check (last_status in ('ok', 'error')),
  last_message text,
  last_counts  jsonb,
  held         jsonb,
  created_by   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table vendor_syncs enable row level security; -- read and written only through the app's server
