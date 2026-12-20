// Activity on a real Postgres (migration 0029): visits add up per day, the screen loads, the public key can't touch it.
import { describe, expect, it } from "vitest";
import { buildActivity } from "@/domain/activity";
import { loadActivity, recordActivity } from "@/server/activity";
import { freshDb } from "./testDb";

describe("activity table", () => {
  it("adds visits up per person and day, and feeds the Activity screen", async () => {
    const { sql } = await freshDb();
    const u = "00000000-0000-4000-8000-000000000001";
    await sql.query("insert into auth.users (id, email) values ($1, 'hemraj@x.com')", [u]);
    await sql.query("insert into people (user_id, email, name) values ($1, 'hemraj@x.com', 'Hemraj')", [u]);
    await sql.query("insert into memberships (user_id, role, vendor_id) values ($1, 'vendor_admin', (select id from vendors limit 1))", [u]);
    const now = new Date("2026-12-20T14:00:00Z");
    await recordActivity(sql, { userId: u, kind: "screen", what: "Shop", device: "phone", now });
    await recordActivity(sql, { userId: u, kind: "screen", what: "Shop", standalone: true, now });
    await recordActivity(sql, { userId: u, kind: "action", what: "confirm", now });
    await recordActivity(sql, { userId: u, kind: "search", what: "salmon", now }); // migration 0030 allows it
    const [r] = await sql.query<{ hits: number; device: string; standalone: boolean; day: string | Date }>("select hits, device, standalone, day from activity where kind = 'screen'");
    expect(Number(r.hits)).toBe(2);
    expect(r.device).toBe("phone"); // kept when a later visit doesn't say
    expect(r.standalone).toBe(true);

    const v = buildActivity({ ...(await loadActivity(sql, 7, now)), days: 7 });
    const p = v.people.find((x) => x.userId === u)!;
    expect(p.screens).toEqual([{ what: "Shop", hits: 2 }]);
    expect(p.actions).toEqual([{ what: "Confirmed an order", hits: 1 }]);
    expect(p.homeScreen).toBe(true);
    expect(v.searches).toEqual([{ what: "salmon", hits: 1, found: true, who: ["Hemraj"] }]);
  });

  it("is closed to the public key", async () => {
    const { sql } = await freshDb();
    const [r] = await sql.query<{ anon: boolean; auth: boolean }>(
      "select has_table_privilege('anon', 'activity', 'select') as anon, has_table_privilege('authenticated', 'activity', 'insert') as auth",
    );
    expect(r).toEqual({ anon: false, auth: false });
  });

  it("never breaks the app when it can't write", async () => {
    const { sql } = await freshDb();
    await expect(recordActivity(sql, { userId: "not-a-uuid", kind: "screen", what: "Shop" })).resolves.toBeUndefined();
  });
});
