// Vendors keep their own products (founder, 8/12): list, change one, add one, remove one, or apply a sheet.
// One transaction per save; every change is logged in product_changes (who, what before and after).
import type { Product } from "../../domain/types";
import { isBigRise, type Change, type ProductFields, type SheetPlan } from "../../domain/vendorSheet";
import type { Sql } from "./pgStore";
import { rowToProduct } from "./rows";

export interface Who {
  userId: string;
  name: string;
}

/** The vendor's products that kitchens can see (removed ones aren't listed). */
export async function vendorProducts(sql: Sql, vendorId: string): Promise<Product[]> {
  const rows = await sql.query(
    "select p.*, i.fetched_at as photo_at from products p left join product_images i on i.product_id = p.id where p.vendor_id = $1 and p.removed_at is null order by p.name",
    [vendorId],
  );
  return rows.map(rowToProduct);
}

const pick = (p: ProductFields): ProductFields => ({ name: p.name, category: p.category, pack: p.pack, unit: p.unit, price: p.price, availability: p.availability });

/** Apply a plan (from a sheet, or one product). `remove` = the missing products to take off. */
export async function applyVendorPlan(
  sql: Sql,
  vendorId: string,
  plan: Pick<SheetPlan, "add" | "change"> & { remove?: Product[] },
  who: Who,
): Promise<{ added: number; changed: number; removed: number; bigRises: number }> {
  return sql.transaction(async (tx) => {
    const log = (productId: string, kind: string, before: unknown, after: unknown, bigRise = false) =>
      tx.query("insert into product_changes (product_id, vendor_id, kind, before, after, big_rise, by_user, by_name) values ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8)", [
        productId, vendorId, kind, before === null ? null : JSON.stringify(before), after === null ? null : JSON.stringify(after), bigRise, who.userId, who.name,
      ]);
    let added = 0;
    for (const p of plan.add) {
      // A made-up id already used by another product: add a number so nothing is overwritten.
      let id = p.id;
      for (let i = 2; (await tx.query("select 1 from products where id = $1 and not (vendor_id = $2 and sku = $3)", [id, vendorId, p.sku])).length; i++) id = `${p.id}-${i}`;
      // Same code as a removed product: it comes back (with the sheet's details). Same code as a live one: refused.
      const [r] = await tx.query<{ id: string; back: boolean }>(
        `insert into products (id, vendor_id, name, sku, category, pack, unit, price, catch_weight, heavy, availability)
         values ($1, $2, $3, $4, $5, $6, $7, $8::numeric, $9, $10, $11)
         on conflict (vendor_id, sku) do update set name = excluded.name, category = excluded.category, pack = excluded.pack, unit = excluded.unit,
           price = excluded.price, availability = excluded.availability, catch_weight = excluded.catch_weight, heavy = excluded.heavy,
           removed_at = null, updated_at = now()
         where products.removed_at is not null
         returning id, (xmax <> 0) as back`,
        [id, vendorId, p.name, p.sku, p.category, p.pack, p.unit, p.price, p.catchWeight, p.heavy, p.availability],
      );
      if (!r) throw new Error(`You already have ${p.name}${p.pack ? ` (${p.pack})` : ""}. Change it in your list instead.`);
      await log(r.id, r.back ? "back" : "added", null, pick(p));
      added++;
    }
    let changed = 0;
    let bigRises = 0;
    for (const c of plan.change) {
      const [cur] = await tx.query("select * from products where id = $1 and vendor_id = $2 for update", [c.id, vendorId]);
      if (!cur) continue; // not this vendor's: ignored
      const before = pick(rowToProduct(cur));
      const a = c.after;
      await tx.query(
        `update products set name = $3, category = $4, pack = $5, unit = $6, price = $7::numeric, availability = $8,
           catch_weight = ($6 in ('lb', 'kg')), removed_at = null, updated_at = now() where id = $1 and vendor_id = $2`,
        [c.id, vendorId, a.name, a.category, a.pack, a.unit, a.price, a.availability],
      );
      const rise = isBigRise(before.price, a.price);
      await log(c.id, "changed", before, pick(a), rise);
      changed++;
      if (rise) bigRises++;
    }
    let removed = 0;
    for (const p of plan.remove ?? []) {
      const r = await tx.query("update products set removed_at = now(), updated_at = now() where id = $1 and vendor_id = $2 and removed_at is null returning id", [p.id, vendorId]);
      if (r.length) {
        await log(p.id, "removed", pick(p), null);
        removed++;
      }
    }
    return { added, changed, removed, bigRises };
  });
}

/** One product's change, e.g. from the Products screen. */
export async function changeOne(sql: Sql, vendorId: string, id: string, edit: Partial<ProductFields>, who: Who) {
  const [cur] = await sql.query("select * from products where id = $1 and vendor_id = $2 and removed_at is null", [id, vendorId]);
  if (!cur) throw new Error("That product isn't in your list any more");
  const p = rowToProduct(cur);
  const after = { ...pick(p), ...edit };
  const change: Change = { id, before: pick(p), after, bigRise: isBigRise(p.price, after.price) };
  return applyVendorPlan(sql, vendorId, { add: [], change: [change] }, who);
}

export async function removeOne(sql: Sql, vendorId: string, id: string, who: Who) {
  const [cur] = await sql.query("select * from products where id = $1 and vendor_id = $2", [id, vendorId]);
  if (!cur) throw new Error("That product isn't in your list");
  return applyVendorPlan(sql, vendorId, { add: [], change: [], remove: [rowToProduct(cur)] }, who);
}

/** Price rises over 20% in the last `days` days, newest first (for the order desk). */
export async function recentBigRises(sql: Sql, days = 7) {
  const rows = await sql.query<Record<string, unknown>>(
    `select c.product_id, c.before, c.after, c.by_name, c.at, v.name as vendor from product_changes c join vendors v on v.id = c.vendor_id
      where c.big_rise and c.at > now() - make_interval(days => $1) order by c.at desc limit 50`,
    [days],
  );
  return rows.map((r) => {
    const b = (typeof r.before === "string" ? JSON.parse(r.before) : r.before) as ProductFields;
    const a = (typeof r.after === "string" ? JSON.parse(r.after) : r.after) as ProductFields;
    return { productId: String(r.product_id), vendor: String(r.vendor), name: a.name, pack: a.pack, before: Number(b.price), after: Number(a.price), by: String(r.by_name ?? ""), at: new Date(String(r.at)).toISOString() };
  });
}
