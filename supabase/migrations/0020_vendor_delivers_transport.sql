-- 0020 · Vendors that deliver on Virgin Gorda themselves, and a charge for every extra car run (founder, 11/12/2026).
--
-- 1. New route "vendor_delivers": the vendor brings the boxes to Gun Creek (or the Valley) itself — no Speedy's
--    freight and no Gun Creek car run, so neither is charged. Supa Valu (Virgin Gorda) and RTW (Rite Way
--    Virgin Gorda: Wednesday and Friday, Gun Creek 1:30–3:30 pm), from their answers of 9/12.
-- 2. New card charge kind "transport": when a shipment moves to another day or sailing after the order was charged
--    and the car still runs the old trip, the extra run to Gun Creek is charged ("every time the car is used").

alter table vendor_orders drop constraint vendor_orders_route_check;
alter table vendor_orders add constraint vendor_orders_route_check
  check (route in ('speedys_gun_creek','speedys_spanish_town','barge','vendor_delivers'));

alter table card_charges drop constraint card_charges_kind_check;
alter table card_charges add constraint card_charges_kind_check check (kind in ('order','adjustment','transport'));
-- One order charge per order-day still; a transport charge can sit beside it.
alter table card_charges drop constraint card_charges_kind_order_id_delivery_date_key;
create unique index card_charges_one_order_charge on card_charges (order_id, delivery_date) where kind = 'order';

alter table vendors add column own_delivery_eta text;  -- "13:30": when a vendor that delivers on Virgin Gorda arrives
alter table vendors add constraint vendors_own_delivery_eta_hhmm check (own_delivery_eta is null or own_delivery_eta ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

-- ── Live vendors (no-op where they don't exist, e.g. in tests) ─────────────────────────────────────────
-- Supa Valu delivers to Gun Creek itself; its time is "flexible" (the usual 1:30 pm until it gives one).
update vendors set drop_points = '{vendor_virgin_gorda}' where id = 'supa-valu';

-- RTW (Rite Way, Virgin Gorda): a separate vendor from RiteWay (Tortola). No price list yet.
insert into vendors (id, name, short, drop_points, delivery_days, minimum_order, phone, own_delivery_eta, order_email, order_cc)
select 'rtw', 'RTW (Rite Way Virgin Gorda)', 'RT', '{vendor_virgin_gorda}', '{3,5}', 0, '+12843476289', '13:30',
       'rmatthew@rtwbvi.com', '{lsimon@rtwbvi.com,custserv@rtwbvi.com}'
 where exists (select 1 from vendors where id = 'supa-valu')
on conflict (id) do nothing;
