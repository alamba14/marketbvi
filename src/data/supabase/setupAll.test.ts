import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
it("setup_all.sql runs in one go on a fresh database", async () => {
  const db = new PGlite();
  // Supabase already has these; the stub stands in for them here.
  await db.exec(`create schema auth; create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create function auth.role() returns text language sql as $$ select 'authenticated' $$;`);
  await db.exec(readFileSync("supabase/setup_all.sql", "utf8"));
  const r = await db.query<{ n: number }>("select count(*)::int as n from products");
  expect(r.rows[0].n).toBe(31);
}, 60000);
