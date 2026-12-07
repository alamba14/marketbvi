-- 0015 Product photos (founder, 7/12). Each product can carry its retail barcode; a small photo (a thumbnail of
-- about 200 px, found by exact barcode in Open Food Facts, or later the vendor's own) is kept here and served by
-- /api/img/<product id> with long caching. Never a large original, never linked from another site.
alter table products add column if not exists barcode text;
-- null = not looked for yet; 'found' = a photo is in product_images; 'none' = looked, no exact match.
alter table products add column if not exists photo text check (photo in ('found', 'none'));

create table if not exists product_images (
  product_id  text primary key references products (id) on delete cascade,
  mime        text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  bytes       bytea not null check (octet_length(bytes) <= 200000),
  source      text not null,          -- e.g. 'openfoodfacts:0074410942717' (CC BY-SA) or 'vendor'
  fetched_at  timestamptz not null default now()
);
alter table product_images enable row level security; -- read only through the app's server
