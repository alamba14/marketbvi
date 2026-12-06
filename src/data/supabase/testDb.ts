// Test helper: a real Postgres (PGlite, in-process) with our migrations and seed applied.
// Supabase's `auth` and `storage` schemas are stubbed with what our migrations use.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "./pgStore";

export const SUPABASE_STUB = `
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'authenticated') $$;
do $$ begin if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if; end $$;
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if; end $$;
create table if not exists auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, factor_type text, status text);
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text not null, owner uuid);
alter table storage.objects enable row level security;
`;

const root = path.resolve(__dirname, "../../../supabase");

export function migrationFiles(): string[] {
  const dir = path.join(root, "migrations");
  return readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => path.join(dir, f));
}

export function pgliteSql(db: PGlite | Parameters<Parameters<PGlite["transaction"]>[0]>[0]): Sql {
  return {
    async query(text, params) {
      const r = await db.query(text, params as unknown[] | undefined);
      return r.rows as never[];
    },
    async transaction(fn) {
      if ("transaction" in db && typeof (db as PGlite).transaction === "function") {
        return (db as PGlite).transaction((tx) => fn(pgliteSql(tx)));
      }
      return fn(pgliteSql(db)); // already inside a transaction
    },
  };
}

/** Fresh database: auth stub → migrations 0001… → seed. */
export async function freshDb(opts: { seed?: boolean } = {}): Promise<{ db: PGlite; sql: Sql }> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const f of migrationFiles()) {
    try {
      await db.exec(readFileSync(f, "utf8"));
    } catch (e) {
      throw new Error(`${path.basename(f)}: ${(e as Error).message}`);
    }
  }
  if (opts.seed !== false) await db.exec(readFileSync(path.join(root, "seed.sql"), "utf8"));
  return { db, sql: pgliteSql(db) };
}
