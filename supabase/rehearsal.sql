-- Rehearsal data for the live app (run once; safe to run again). Not part of the migrations.
-- A test kitchen at Gun Creek and a test vendor dropping at Speedy's, Monday to Saturday, with
-- a few products that exercise every rule (catch weight, heavy boxes, cold check), and a demo card
-- (the card processor is not chosen yet: the mock processor accepts tok_demo_visa).
insert into properties (id, name, kind, area, delivery_point, barge_days, status, pay_day_of_month, approver, backup_approver, bank, is_test)
values ('test-kitchen', 'MarketBVI Test Kitchen', 'restaurant', 'north_sound', 'gun_creek', '{}', 'active', 5, 'Founder (test)', 'Order desk (test)', 'Test bank', true)
on conflict (id) do update set is_test = true, status = 'active';

insert into vendors (id, name, short, drop_points, delivery_days, minimum_order, phone, bank_name, account_last4, is_test)
values ('test-vendor', 'Test Vendor', 'TV', '{speedys_road_town}', '{1,2,3,4,5,6}', 0, null, 'Test bank', '0000', true)
on conflict (id) do update set is_test = true;

insert into products (id, vendor_id, name, sku, category, pack, unit, price, catch_weight, heavy, availability) values
  ('tv-limes',     'test-vendor', 'Test limes',               'T-001', 'produce',      '40 lb case',  'case',   10.00, false, false, 'in'),
  ('tv-mahi',      'test-vendor', 'Test mahi mahi fillet',    'T-002', 'seafood',      'per lb',      'lb',     12.00, true,  false, 'in'),
  ('tv-chicken',   'test-vendor', 'Test chicken breast',      'T-003', 'meat',         '4 × 10 lb',   'case',   40.00, false, false, 'in'),
  ('tv-butter',    'test-vendor', 'Test butter, unsalted',    'T-004', 'dairy',        '36 × 1 lb',   'case',   30.00, false, false, 'in'),
  ('tv-flour',     'test-vendor', 'Test flour, 50 lb sack',   'T-005', 'dry',          '50 lb',       'sack',   25.00, false, true,  'in'),
  ('tv-water',     'test-vendor', 'Test water, 24 bottles',   'T-006', 'beverage',     '24 × 500 ml', 'case',    8.00, false, true,  'in'),
  ('tv-wine',      'test-vendor', 'Test white wine',          'T-007', 'wine_spirits', '750 ml',      'bottle', 15.00, false, false, 'in'),
  ('tv-baguette',  'test-vendor', 'Test baguette',            'T-008', 'bakery',       'each',        'each',    3.00, false, false, 'low')
on conflict (id) do nothing;

insert into cards_on_file (property_id, brand, last4, token)
values ('test-kitchen', 'Visa', '4242', 'tok_demo_visa')
on conflict (property_id) do nothing;
