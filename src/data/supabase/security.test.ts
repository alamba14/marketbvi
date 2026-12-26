import { describe, expect, it } from "vitest";
import { freshDb } from "./testDb";

// Security review (6/12, migration 0014): with the public key, the database is read-only. Every change goes
// through the server, its permission table and the order log.
describe("direct database access is read-only", () => {
  it("no table can be written by the public key, signed in or not; signed-out reads nothing", async () => {
    const { sql } = await freshDb();
    const rows = await sql.query<{ t: string; ins: boolean; upd: boolean; del: boolean; anon_sel: boolean }>(
      `select c.relname as t,
              has_table_privilege('authenticated', c.oid, 'insert') as ins,
              has_table_privilege('authenticated', c.oid, 'update') as upd,
              has_table_privilege('authenticated', c.oid, 'delete') as del,
              has_table_privilege('anon', c.oid, 'select') as anon_sel
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'`,
    );
    expect(rows.length).toBeGreaterThan(15);
    for (const r of rows) expect([r.t, r.ins, r.upd, r.del, r.anon_sel]).toEqual([r.t, false, false, false, false]);
  });
  it("every policy only reads, and every table has row security on", async () => {
    const { sql } = await freshDb();
    const writes = await sql.query<{ t: string; p: string }>("select tablename as t, policyname as p from pg_policies where schemaname = 'public' and cmd <> 'SELECT'");
    expect(writes).toEqual([]);
    const open = await sql.query<{ t: string }>(
      "select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity",
    );
    expect(open).toEqual([]);
  });
  it("signed in, direct reads never see bank details, order emails, customer numbers or a pending sign-off (QA 25/12, 0033)", async () => {
    const { sql } = await freshDb();
    const col = (t: string, c: string) =>
      sql.query<{ ok: boolean }>("select has_column_privilege('authenticated', $1, $2, 'select') as ok", [`public.${t}`, c]).then((r) => r[0].ok);
    for (const c of ["account_encrypted", "bank_name", "account_last4", "order_email", "order_cc", "customer_numbers"]) expect([c, await col("vendors", c)]).toEqual([c, false]);
    expect(await col("vendor_orders", "confirm_draft")).toBe(false);
    // Everything else still reads as before.
    expect(await col("vendors", "name")).toBe(true);
    expect(await col("vendor_orders", "status")).toBe(true);
  });
});
