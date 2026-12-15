import { describe, expect, it } from "vitest";
import { freshDb } from "./testDb";
import { rowToVendor } from "./rows";

describe("migration 0022: Sea World (Mr Fish) prices", () => {
  it("adds the vendor and its 87 real prices", async () => {
    const { db } = await freshDb();
    const v = (await db.query<Record<string, unknown>>("select * from vendors where id = 'mr-fish'")).rows[0];
    expect(rowToVendor(v)).toMatchObject({ name: "Sea World (Mr Fish)", short: "MF", dropPoints: ["speedys_road_town"], orderEmail: "jr.nobles@seaworldpr.com" });
    const p = (await db.query<{ sku: string; price: string; unit: string; catch_weight: boolean }>("select sku, price, unit, catch_weight from products where vendor_id = 'mr-fish'")).rows;
    expect(p).toHaveLength(87);
    expect(p.find((r) => r.sku === "003101")).toMatchObject({ price: "28.99", unit: "lb", catch_weight: true });
    expect(p.find((r) => r.sku === "305048780")).toMatchObject({ price: "187.99", unit: "each", catch_weight: false });
  });
});
