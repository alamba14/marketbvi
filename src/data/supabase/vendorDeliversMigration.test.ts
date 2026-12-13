import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { freshDb } from "./testDb";
import { rowToVendor } from "./rows";

// Migration 0020's data part, run on a database holding the live vendor ids (the test seed has no supa-valu).
const sqlFile = readFileSync(path.resolve(__dirname, "../../../supabase/migrations/0020_vendor_delivers_transport.sql"), "utf8");
const dataPart = sqlFile.slice(sqlFile.indexOf("-- ── Live vendors"));

describe("migration 0020", () => {
  it("Supa Valu and RTW deliver on Virgin Gorda; transport charges can sit beside the order charge", async () => {
    const { db } = await freshDb({ seed: false }); // the demo seed has Supa Valu and RTW since 13/12
    await db.query("insert into vendors (id, name, short, drop_points, delivery_days) values ('supa-valu', 'Supa Valu', 'SV', '{speedys_road_town,trellis_bay_barge}', '{1,2,3,4,5,6}')");
    await db.exec(dataPart);
    const rows = (await db.query<Record<string, unknown>>("select * from vendors where id in ('supa-valu','rtw')")).rows;
    const v = (id: string) => rowToVendor(rows.find((r) => r.id === id)!);
    expect(v("supa-valu").dropPoints).toEqual(["vendor_virgin_gorda"]);
    expect(v("rtw")).toMatchObject({ name: "RTW (Rite Way Virgin Gorda)", dropPoints: ["vendor_virgin_gorda"], deliveryDays: [3, 5], ownDeliveryEta: "13:30", orderEmail: "rmatthew@rtwbvi.com" });
    // the route and charge kinds are accepted
    const cons = (await db.query<{ def: string }>("select pg_get_constraintdef(oid) as def from pg_constraint where conname in ('vendor_orders_route_check','card_charges_kind_check')")).rows.map((r) => r.def).join(" ");
    expect(cons).toContain("vendor_delivers");
    expect(cons).toContain("transport");
  });
});
