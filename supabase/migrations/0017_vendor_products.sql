-- 0017 Vendors keep their own products (founder, 8/12). A removed product is hidden from kitchens but kept,
-- so past orders, statements and My list still read; adding the same code again brings it back.
-- Every change a vendor (or the order desk) makes is logged; price rises over 20% are flagged for the order desk.
alter table products add column if not exists removed_at timestamptz;

create table if not exists product_changes (
  id          bigserial primary key,
  product_id  text not null references products (id) on delete cascade,
  vendor_id   text not null references vendors (id),
  kind        text not null check (kind in ('added', 'changed', 'removed', 'back')),
  before      jsonb,
  after       jsonb,
  big_rise    boolean not null default false,
  by_user     text,
  by_name     text,
  at          timestamptz not null default now()
);
create index if not exists product_changes_rises on product_changes (big_rise, at desc);
create index if not exists product_changes_vendor on product_changes (vendor_id, at desc);
alter table product_changes enable row level security; -- read only through the app's server
