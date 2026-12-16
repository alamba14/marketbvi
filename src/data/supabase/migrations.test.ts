import { describe, expect, it } from "vitest";
import { freshDb } from "./testDb";

describe("migrations on a real Postgres", () => {
  it("0001–0005 and the seed apply cleanly", async () => {
    const { sql } = await freshDb();
    const [p] = await sql.query<{ n: string | number }>("select count(*) as n from products");
    expect(Number(p.n)).toBe(38 + 87 + 4); // + Supa Valu and RTW demo products (13/12) + Sea World real prices (0022, 0025)
    const tables = (await sql.query<{ t: string }>("select table_name as t from information_schema.tables where table_schema = 'public' order by 1")).map((r) => r.t);
    expect(tables).toEqual(expect.arrayContaining(["orders", "vendor_orders", "order_lines", "box_checkpoints", "check_ins", "credit_requests", "problems", "card_charges", "payment_runs", "payment_lines", "memberships", "cards_on_file"]));
  }, 60_000);

  it("every table has row level security on", async () => {
    const { sql } = await freshDb({ seed: false });
    const off = await sql.query<{ t: string }>("select relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity");
    expect(off.map((r) => r.t)).toEqual([]);
  }, 60_000);

  it("memberships: a buyer role needs a property, a vendor role a vendor", async () => {
    const { sql } = await freshDb();
    await sql.query("insert into auth.users (id) values ('00000000-0000-0000-0000-000000000001')");
    await sql.query("insert into memberships (user_id, property_id, role) values ('00000000-0000-0000-0000-000000000001', 'saba-rock', 'chef')");
    await expect(sql.query("insert into memberships (user_id, vendor_id, role) values ('00000000-0000-0000-0000-000000000001', 'riteway', 'chef')")).rejects.toThrow();
    await expect(sql.query("insert into memberships (user_id, property_id, role) values ('00000000-0000-0000-0000-000000000001', 'saba-rock', 'chef')")).rejects.toThrow(); // duplicate
  }, 60_000);
});
