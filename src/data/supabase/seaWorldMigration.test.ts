import { describe, expect, it } from "vitest";
import { freshDb } from "./testDb";
import { rowToVendor } from "./rows";

describe("migration 0022: Sea World (Mr Fish) prices", () => {
  it("adds the vendor and its 87 real prices", async () => {
    const { db } = await freshDb();
    const v = (await db.query<Record<string, unknown>>("select * from vendors where id = 'mr-fish'")).rows[0];
    expect(rowToVendor(v)).toMatchObject({ name: "Sea World (Mr Fish)", short: "MF", dropPoints: ["speedys_road_town"], orderEmail: "jr.nobles@seaworldpr.com" });
    const p = (await db.query<{ sku: string; price: string; unit: string; catch_weight: boolean }>("select sku, price, unit, catch_weight from products where vendor_id = 'mr-fish'")).rows;
    expect(p).toHaveLength(91); // 87 (0022) + 4 from the Biras Creek invoices (0025)
    expect(p.find((r) => r.sku === "003101")).toMatchObject({ price: "28.99", unit: "lb", catch_weight: true });
    expect(p.find((r) => r.sku === "305048780")).toMatchObject({ price: "187.99", unit: "each", catch_weight: false });
  });
});

describe("migration 0023: Sea World's answers and weekly price lists", () => {
  it("delivers Mon–Fri, closed on holidays, new list on Mondays; scallops by the 8 lb box", async () => {
    const { db } = await freshDb();
    const v = rowToVendor((await db.query<Record<string, unknown>>("select * from vendors where id = 'mr-fish'")).rows[0]);
    expect(v).toMatchObject({ deliveryDays: [1, 2, 3, 4, 5], closedOnHolidays: true, minimumOrder: 0, priceListDay: 1 });
    const s = (await db.query<{ unit: string; price: string; catch_weight: boolean }>("select unit, price, catch_weight from products where vendor_id = 'mr-fish' and sku = '001450'")).rows[0];
    expect(s).toEqual({ unit: "box", price: "42.99", catch_weight: false });
  });
});
