// Server-only Postgres connection (Supabase). Uses DATABASE_URL (transaction pooler → prepare: false).
// Only imported by API routes.
import postgres from "postgres";
import type { Sql } from "@/data/supabase/pgStore";

type Pg = postgres.Sql;
type PgTx = postgres.TransactionSql;

let client: Pg | null = null;

function adapter(db: Pg | PgTx, inTx: boolean): Sql {
  return {
    async query(text, params) {
      return (await db.unsafe(text, (params ?? []) as never[])) as never[];
    },
    async transaction(fn) {
      if (inTx) return fn(adapter(db, true));
      return (db as Pg).begin((tx) => fn(adapter(tx, true))) as never;
    },
  };
}

export function serverSql(): Sql {
  // DATABASE_URL (set by hand) or POSTGRES_URL (set by the Supabase ↔ Vercel integration; transaction pooler).
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  // The server decides parameter types (postgres v4 default), so JSON and dates go in as their column types.
  client ??= postgres(url, { prepare: false, max: 5, idle_timeout: 20 });
  return adapter(client, false);
}
