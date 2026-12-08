-- 0016 Photos by name (founder, 8/12). For products with no barcode (or none found by barcode), the 5-minute job
-- searches Open Food Facts by name and keeps its best match here; a MarketBVI admin says "right photo" or "wrong"
-- before anything shows in the app. One row per product, so a product is searched once.
create table if not exists photo_suggestions (
  product_id    text primary key references products (id) on delete cascade,
  status        text not null check (status in ('open', 'yes', 'no', 'nomatch')),
  code          text,             -- Open Food Facts product code of the suggestion
  off_name      text,
  off_brand     text,
  off_quantity  text,
  image_url     text,             -- https://images.openfoodfacts.org/... (preview while reviewing)
  score         real,
  searched_at   timestamptz not null default now(),
  answered_at   timestamptz,
  answered_by   text
);
create index if not exists photo_suggestions_open on photo_suggestions (status, score desc);
alter table photo_suggestions enable row level security; -- read only through the app's server
