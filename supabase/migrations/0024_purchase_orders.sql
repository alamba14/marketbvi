-- 0024 Purchase orders (founder, 15/12): one number the kitchen's accounts, the vendor and MarketBVI all use.
-- Kitchens: how they number POs (MarketBVI's MB-3001-MF, their own series IKG-1042, or typed at checkout).
alter table properties add column if not exists po_mode text not null default 'marketbvi' check (po_mode in ('marketbvi', 'series', 'chef'));
alter table properties add column if not exists po_prefix text;
alter table properties add column if not exists po_start integer check (po_start >= 1);
-- Vendors: their own customer number for each kitchen ({"ikigai": "BIRAS-01"}), printed on every PO and order.
alter table vendors add column if not exists customer_numbers jsonb not null default '{}'::jsonb;
-- Each vendor's part of an order carries the kitchen's PO number (null = the vendor order id, MB-3001-MF).
alter table vendor_orders add column if not exists po_number text;
create index if not exists vendor_orders_po on vendor_orders (property_id, po_number);
