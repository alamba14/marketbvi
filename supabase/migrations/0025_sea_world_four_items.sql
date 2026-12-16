-- 0025 Sea World (Mr Fish): four items Biras Creek buys that were not on the 15/12 lists (founder, 16/12).
-- Prices from Sea World's invoices to Biras Creek (0063974-IN 6/11/2026, 0064140-IN 10/11/2026); the next weekly list updates them.
insert into products (id, vendor_id, name, sku, category, pack, unit, price, catch_weight, heavy) values
  ('mf-305122780', 'mr-fish', 'Pickled ginger, white', '305122780', 'dry', '20 lb', 'each', 70.99, false, true),
  ('mf-305177780', 'mr-fish', 'Wasabi powder', '305177780', 'dry', '2.2 lb', 'each', 13.99, false, false),
  ('mf-305455780', 'mr-fish', 'Yuzu extract', '305455780', 'dry', '6.7 oz', 'each', 16.99, false, false),
  ('mf-307499780', 'mr-fish', 'Sea bass portions, 6 oz', '307499780', 'frozen', '10 lb box, per lb', 'lb', 43.99, true, false)
on conflict (vendor_id, sku) do update set name = excluded.name, category = excluded.category, pack = excluded.pack,
  unit = excluded.unit, price = excluded.price, catch_weight = excluded.catch_weight, heavy = excluded.heavy,
  removed_at = null, updated_at = now();
