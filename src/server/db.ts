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

/** Same Supabase pooler, session mode (port 5432) instead of transaction mode (6543). */
export function sessionPooler(url: string): string {
  return url.replace(/(pooler\.supabase\.com):6543(\/|$)/, "$1:5432$2");
}

export function serverSql(): Sql {
  // DATABASE_URL (set by hand) or POSTGRES_URL (set by the Supabase ↔ Vercel integration; transaction pooler).
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  // The server decides parameter types (postgres v4 default), so JSON and dates go in as their column types.
  // That needs the full Postgres protocol (Parse → Describe → Flush, then Bind): Supabase's *transaction*
  // pooler (port 6543) never answers the Flush, so every query with a text parameter hung until the
  // function timed out. The *session* pooler (port 5432, same host and login) speaks the full protocol.
  // Small pool, short idle time: each serverless instance gives its connection back quickly.
  client ??= postgres(sessionPooler(url), { prepare: false, max: 2, idle_timeout: 5, max_lifetime: 60, connect_timeout: 10 });
  return adapter(client, false);
}
