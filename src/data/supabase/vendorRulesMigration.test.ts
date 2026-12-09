import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { freshDb } from "./testDb";
import { rowToVendor } from "./rows";

// Migration 0019's data part, run on vendors named as on the live database (the test seed has none of them).
const sqlFile = readFileSync(path.resolve(__dirname, "../../../supabase/migrations/0019_vendor_order_rules.sql"), "utf8");
const dataPart = sqlFile.slice(sqlFile.indexOf("-- ── Live vendors"));

describe("migration 0019 on the live vendors", () => {
  it("stores each vendor's answers and reads them back as order rules", async () => {
    const { db } = await freshDb();
    for (const id of ["k-marks", "caribbean-cellars", "gourmet-foods", "supa-valu", "botella", "tico", "french-deli", "mr-fish"])
      await db.query("insert into vendors (id, name, short, drop_points, delivery_days) values ($1, $1, upper(substr(replace($1, '-', ''), 1, 4)), '{speedys_road_town}', '{1,2}') on conflict (id) do nothing", [id]);
    await db.exec(dataPart);
    const rows = (await db.query<Record<string, unknown>>("select * from vendors")).rows;
    const v = (id: string) => rowToVendor(rows.find((r) => r.id === id)!);
    expect(v("k-marks").orderRule).toEqual({ cutoff: "13:00", daysBefore: 1, orderDays: [1, 2, 3, 4, 5] });
    expect(v("supa-valu")).toMatchObject({ closedOnHolidays: true, orderEmail: "tamara@supavalufoodservice.com", orderCc: ["vgsales@supavalufoodservice.com"] });
    expect(v("gourmet-foods").orderRule).toBeUndefined();
    expect(v("gourmet-foods").minimumOrder).toBe(150);
    expect(v("tico").orderRule?.orderDays).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(v("french-deli").orderRule).toEqual({ cutoff: "18:00", daysBefore: 2, orderDays: [1, 2, 3, 4, 5, 6] });
    expect(v("mr-fish").name).toBe("Sea World (Mr Fish)");
    expect(v("bobbys")).toMatchObject({ name: "Bobby's Marketplace", short: "BB", orderRule: { cutoff: "08:00", daysBefore: 1, orderDays: [1, 2, 3, 4, 5] } });
    expect(v("caribbean-cellars").dropPoints).toEqual(["speedys_road_town", "trellis_bay_barge"]);
  });
});
