import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { SUPABASE_STUB } from "./testDb";
it("setup_all.sql runs in one go on a fresh database", async () => {
  const db = new PGlite();
  // Supabase already has these; the stub stands in for them here.
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/setup_all.sql", "utf8"));
  const r = await db.query<{ n: number }>("select count(*)::int as n from products");
  expect(r.rows[0].n).toBe(31);
}, 60000);
