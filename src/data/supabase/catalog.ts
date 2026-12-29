import type { Catalog } from "../core/store";
import type { Sql } from "./pgStore";
import { rowToProduct, rowToProperty, rowToVendor } from "./rows";

/** A fingerprint that changes whenever any row of the catalog tables is added, changed or deleted:
 *  every write gives the row a new xmin, so count + sum(xmin) moves. One small query (no rows sent back)
 *  instead of shipping ~10,000 products from the database on every request (13/12: the app got slow). */
const VERSION_SQL = `select concat_ws(':',
  (select count(*) || '.' || coalesce(sum(xmin::text::bigint), 0) from products),
  (select count(*) || '.' || coalesce(sum(xmin::text::bigint), 0) from product_images),
  (select count(*) || '.' || coalesce(sum(xmin::text::bigint), 0) from vendors),
  (select count(*) || '.' || coalesce(sum(xmin::text::bigint), 0) from properties)) as v`;

let cached: { version: string; catalog: Catalog } | null = null;

export async function catalogVersion(sql: Sql): Promise<string> {
  const [r] = await sql.query<{ v: string }>(VERSION_SQL);
  return String(r.v);
}

/** Every property (paused or still setting up ones too: their deliveries and pay day carry on), vendors and products.
 *  Kept in memory on the server and reloaded only when the fingerprint changes. Only placeOrder checks the property's hold. */
export async function loadCatalogVersioned(sql: Sql, knownVersion?: string): Promise<{ version: string; catalog: Catalog }> {
  const version = knownVersion ?? (await catalogVersion(sql));
  if (cached?.version === version) return cached;
  const [p, v, pr] = await Promise.all([
    sql.query("select * from properties order by name"),
    sql.query("select * from vendors order by name"),
    sql.query("select p.*, i.fetched_at as photo_at from products p left join product_images i on i.product_id = p.id order by p.vendor_id, p.name"),
  ]);
  cached = { version, catalog: { properties: p.map(rowToProperty), vendors: v.map(rowToVendor), products: pr.map(rowToProduct) } };
  return cached;
}

export async function loadCatalog(sql: Sql): Promise<Catalog> {
  return (await loadCatalogVersioned(sql)).catalog;
}

/** Tests only: forget the cached catalog. */
export function forgetCatalog() {
  cached = null;
}
