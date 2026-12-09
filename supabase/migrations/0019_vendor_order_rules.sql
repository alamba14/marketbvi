-- 0019 · Each vendor's own order rules (from the vendors' answers, 9/12/2026).
-- Kitchens close at the vendor's own deadline less the order desk's send buffer (planner.ts vendorCutoff),
-- never later than MarketBVI's 6 pm cutoff. Vendors closed on public holidays don't deliver on them.

alter table vendors add column order_cutoff text;                                 -- "13:00"; null = MarketBVI's cutoff only
alter table vendors add column order_days_before smallint not null default 1;     -- calendar days before delivery
alter table vendors add column order_days smallint[] not null default '{}';       -- days the vendor takes orders (0 = Sunday)
alter table vendors add column closed_on_holidays boolean not null default false;
alter table vendors add column order_email text;                                  -- where the order desk sends orders
alter table vendors add column order_cc text[] not null default '{}';

alter table vendors add constraint vendors_order_cutoff_hhmm check (order_cutoff is null or order_cutoff ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
alter table vendors add constraint vendors_order_days_before_range check (order_days_before between 0 and 7);

-- ── Live vendors: their answers (no-op where a vendor doesn't exist, e.g. in tests) ──────────────────────
update vendors set order_cutoff = '13:00', order_days_before = 1, order_days = '{1,2,3,4,5}', delivery_days = '{1,2,3,4,5}',
  drop_points = '{speedys_road_town,trellis_bay_barge}', minimum_order = 0, order_email = 'wholesale.kmarks@gmail.com'
  where id = 'k-marks';

update vendors set order_cutoff = '13:00', order_days_before = 1, order_days = '{1,2,3,4,5,6}', delivery_days = '{1,2,3,4,5,6}',
  drop_points = '{speedys_road_town,trellis_bay_barge}', minimum_order = 0, closed_on_holidays = true,
  order_email = 'provisioning@caribbeancellars.com',
  order_cc = '{odalis.hogan@caribbeancellars.com,celicha.stoddard@caribbeancellars.com,corders@caribbeancellars.com}'
  where id = 'caribbean-cellars';

-- Gourmet Foods takes same-day orders: no rule of its own (MarketBVI's cutoff applies).
update vendors set order_cutoff = null, order_days = '{}', delivery_days = '{1,2,3,4,5,6}',
  drop_points = '{speedys_road_town}', minimum_order = 150, order_email = 'provisioning@gourmetfoodsbvi.com'
  where id = 'gourmet-foods';

update vendors set order_cutoff = '11:00', order_days_before = 1, order_days = '{1,2,3,4,5,6}', delivery_days = '{1,2,3,4,5,6}',
  minimum_order = 0, closed_on_holidays = true,
  order_email = 'tamara@supavalufoodservice.com', order_cc = '{vgsales@supavalufoodservice.com}'
  where id = 'supa-valu';

-- Botella takes orders every day, no cutoff.
update vendors set order_cutoff = null, order_days = '{}', delivery_days = '{1,2,3,4,5,6}',
  drop_points = '{speedys_road_town,trellis_bay_barge}', minimum_order = 0, phone = '+12843403615',
  order_email = 'menna@bvigin.com', order_cc = '{contact@botellabvi.com}'
  where id = 'botella';

update vendors set order_cutoff = '15:00', order_days_before = 1, order_days = '{0,1,2,3,4,5,6}', delivery_days = '{1,2,3,4,5,6}',
  drop_points = '{speedys_road_town}', minimum_order = 150,
  order_email = 'orders@ticobvi.com', order_cc = '{anne@ticobvi.com}'
  where id = 'tico';

-- French Deli: 2 days' notice (no time given: 6 pm assumed, to confirm). Urgent orders the day before go through the order desk.
update vendors set order_cutoff = '18:00', order_days_before = 2, order_days = '{1,2,3,4,5,6}',
  minimum_order = 0, order_email = 'wholesale@frenchdelibvi.com',
  order_cc = '{remi.craquelin@frenchdelibvi.com,sebastien.craquelin@frenchdelibvi.com}'
  where id = 'french-deli';

-- "Mr Fish" is Sea World. No answers yet: contacts only.
update vendors set name = 'Sea World (Mr Fish)', phone = '+12845429196',
  order_email = 'jr.nobles@seaworldpr.com', order_cc = '{anthony.bridgewater@seaworldpr.com}'
  where id = 'mr-fish';

-- Bobby's: new vendor ("first thing the day before" = 8 am, to confirm). No bank or price list yet,
-- so the setup screen shows it as not ready.
insert into vendors (id, name, short, drop_points, delivery_days, minimum_order, phone, order_cutoff, order_days_before, order_days, order_email, order_cc)
select 'bobbys', 'Bobby''s Marketplace', 'BB', '{speedys_road_town}', '{1,2,3,4,5}', 0, '+12844942189', '08:00', 1, '{1,2,3,4,5}',
       'provisioning@bobbyssupermarket.com', '{bobbys.pricingdept@gmail.com}'
 where exists (select 1 from vendors where id = 'k-marks')
on conflict (id) do nothing;
