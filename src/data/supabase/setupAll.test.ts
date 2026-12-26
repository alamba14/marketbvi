import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { products } from "../mock/seed";
import { SUPABASE_STUB } from "./testDb";
it("setup_all.sql runs in one go on a fresh database", async () => {
  const db = new PGlite();
  // Supabase already has these; the stub stands in for them here.
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/setup_all.sql", "utf8"));
  // Every demo product is there (npm run db:setup-sql after changing the seed); migrations add the real vendors' too.
  const r = await db.query<{ id: string }>("select id from products");
  const ids = new Set(r.rows.map((x) => x.id));
  expect(products.filter((p) => !ids.has(p.id))).toEqual([]);
}, 60000);
