-- 0023 Weekly price lists + Sea World's first answers (founder, 15/12).
-- Vendors whose prices move every week (fresh fish, market prices) name the day the new list is due;
-- that morning the vendor's people and the order desk get a reminder (src/domain/alerts.ts, "price_list").
alter table vendors add column if not exists price_list_day smallint check (price_list_day between 1 and 6);

-- Sea World (Mr Fish): delivers Monday to Friday, drop at Speedy's Road Town (to confirm), no minimum (to confirm),
-- closed on public holidays, new fresh-fish list every Monday.
update vendors set delivery_days = '{1,2,3,4,5}', closed_on_holidays = true, minimum_order = 0, price_list_day = 1
  where id = 'mr-fish';

-- Scallops as the sheet lists them: $42.99 per 1/8 lb box ("PER 1/8lb"), not per lb.
update products set pack = '8 lb box', unit = 'box', catch_weight = false, updated_at = now()
  where vendor_id = 'mr-fish' and sku = '001450';
