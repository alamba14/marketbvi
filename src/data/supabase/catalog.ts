import type { Catalog } from "../core/store";
import type { Sql } from "./pgStore";
import { rowToProduct, rowToProperty, rowToVendor } from "./rows";

/** Every property (paused or still setting up ones too: their deliveries and pay day carry on), vendors and products.
 *  Loaded per request (small; the setup and import screens change them). Only placeOrder checks the property's hold. */
export async function loadCatalog(sql: Sql): Promise<Catalog> {
  const [p, v, pr] = await Promise.all([
    sql.query("select * from properties order by name"),
    sql.query("select * from vendors order by name"),
    sql.query("select * from products order by vendor_id, name"),
  ]);
  return { properties: p.map(rowToProperty), vendors: v.map(rowToVendor), products: pr.map(rowToProduct) };
}
