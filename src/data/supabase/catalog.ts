import type { Catalog } from "../core/store";
import type { Sql } from "./pgStore";
import { rowToProduct, rowToProperty, rowToVendor } from "./rows";

/** Active properties, vendors and products. Loaded per request (small; the import screen changes them). */
export async function loadCatalog(sql: Sql): Promise<Catalog> {
  const [p, v, pr] = await Promise.all([
    sql.query("select * from properties where status = 'active' order by name"),
    sql.query("select * from vendors order by name"),
    sql.query("select * from products order by vendor_id, name"),
  ]);
  return { properties: p.map(rowToProperty), vendors: v.map(rowToVendor), products: pr.map(rowToProduct) };
}
