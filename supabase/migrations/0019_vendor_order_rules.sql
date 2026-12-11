-- 0019 · One standard ordering day for every vendor (founder, 11/12/2026), from the vendors' answers of 9/12.
-- Kitchens order by 10 am the weekday before delivery; the order desk sends each vendor its combined order at 10:30;
-- vendors confirm by 1 pm; chefs answer changes by 3 pm (times in settings.ts). Vendors that take late additions
-- accept them until 2 pm on the same delivery. Vendors closed on public holidays don't deliver on them.

alter table vendors add column late_orders boolean not null default false;
alter table vendors add column closed_on_holidays boolean not null default false;
alter table vendors add column order_email text;                       -- where the order desk sends orders
alter table vendors add column order_cc text[] not null default '{}';

-- ── Live vendors: their answers (no-op where a vendor doesn't exist, e.g. in tests) ──────────────────────
update vendors set delivery_days = '{1,2,3,4,5}', drop_points = '{speedys_road_town,trellis_bay_barge}', minimum_order = 0,
  order_email = 'wholesale.kmarks@gmail.com'
  where id = 'k-marks';

update vendors set delivery_days = '{1,2,3,4,5,6}', drop_points = '{speedys_road_town,trellis_bay_barge}', minimum_order = 0,
  closed_on_holidays = true, order_email = 'provisioning@caribbeancellars.com',
  order_cc = '{odalis.hogan@caribbeancellars.com,celicha.stoddard@caribbeancellars.com,corders@caribbeancellars.com}'
  where id = 'caribbean-cellars';

update vendors set delivery_days = '{1,2,3,4,5,6}', drop_points = '{speedys_road_town}', minimum_order = 150, late_orders = true,
  order_email = 'provisioning@gourmetfoodsbvi.com'
  where id = 'gourmet-foods';

update vendors set delivery_days = '{1,2,3,4,5,6}', minimum_order = 0, closed_on_holidays = true,
  order_email = 'tamara@supavalufoodservice.com', order_cc = '{vgsales@supavalufoodservice.com}'
  where id = 'supa-valu';

update vendors set delivery_days = '{1,2,3,4,5,6}', drop_points = '{speedys_road_town,trellis_bay_barge}', minimum_order = 0,
  late_orders = true, phone = '+12843403615', order_email = 'menna@bvigin.com', order_cc = '{contact@botellabvi.com}'
  where id = 'botella';

update vendors set delivery_days = '{1,2,3,4,5,6}', drop_points = '{speedys_road_town}', minimum_order = 150, late_orders = true,
  order_email = 'orders@ticobvi.com', order_cc = '{anne@ticobvi.com}'
  where id = 'tico';

-- French Deli asked for 2 days' notice; founder 11/12: it moves to the standard day like everyone else (to confirm with them).
update vendors set minimum_order = 0, order_email = 'wholesale@frenchdelibvi.com',
  order_cc = '{remi.craquelin@frenchdelibvi.com,sebastien.craquelin@frenchdelibvi.com}'
  where id = 'french-deli';

-- "Mr Fish" is Sea World. No answers yet: contacts only.
update vendors set name = 'Sea World (Mr Fish)', phone = '+12845429196',
  order_email = 'jr.nobles@seaworldpr.com', order_cc = '{anthony.bridgewater@seaworldpr.com}'
  where id = 'mr-fish';
