// Server-only Postgres connection (Supabase). Uses DATABASE_URL (transaction pooler → prepare: false).
// Only imported by API routes.
import postgres from "postgres";
import type { Sql } from "@/data/supabase/pgStore";

type Pg = postgres.Sql;
type PgTx = postgres.TransactionSql;

let client: Pg | null = null;

/** The session pooler allows a limited number of connections (15). When they're all briefly in use, wait and
 *  try again instead of failing the request (7/12: a catalog import failed this way). Only before any work
 *  was done: a full pool refuses the connection itself. */
const poolFull = (e: unknown) => /max clients reached|EMAXCONNSESSION/i.test(String((e as Error)?.message ?? e));
async function withRoom<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (!poolFull(e) || i >= 5) throw e;
      await new Promise((r) => setTimeout(r, 250 * 2 ** i)); // 0.25, 0.5, 1, 2, 4 s
    }
  }
}

function txAdapter(tx: PgTx): Sql {
  return {
    async query(text, params) {
      return (await tx.unsafe(text, (params ?? []) as never[])) as never[];
    },
    async transaction(fn) {
      return fn(txAdapter(tx));
    },
  };
}

/** Serverless instances get frozen between requests, and a frozen instance never closes its idle connections:
 *  the pooler's 15 session slots then stay taken (7/12: the whole pool idle, imports failing). So the connection
 *  is closed as soon as no work is running on this instance — before the response goes out, never left open. */
let inflight = 0;
async function release() {
  inflight--;
  if (inflight === 0 && client) {
    const c = client;
    client = null;
    await c.end({ timeout: 2 }).catch(() => undefined);
  }
}
async function run<T>(f: (db: Pg) => Promise<T>): Promise<T> {
  inflight++;
  try {
    return await withRoom(() => f(connect()));
  } finally {
    await release();
  }
}

/** Keep one connection for a whole request (sign-in check, catalog, orders, writes) instead of closing and
 *  reopening it between steps; it still closes before the response goes out. */
export async function holdConnection<T>(f: () => Promise<T>): Promise<T> {
  inflight++;
  try {
    return await f();
  } finally {
    await release();
  }
}

const top: Sql = {
  query: (text, params) => run(async (db) => (await db.unsafe(text, (params ?? []) as never[])) as never[]),
  transaction: (fn) => run((db) => db.begin((tx) => fn(txAdapter(tx))) as never),
};

/** Same Supabase pooler, session mode (port 5432) instead of transaction mode (6543). */
export function sessionPooler(url: string): string {
  return url.replace(/(pooler\.supabase\.com):6543(\/|$)/, "$1:5432$2");
}

function connect(): Pg {
  // DATABASE_URL (set by hand) or POSTGRES_URL (set by the Supabase ↔ Vercel integration; transaction pooler).
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  // The server decides parameter types (postgres v4 default), so JSON and dates go in as their column types.
  // That needs the full Postgres protocol (Parse → Describe → Flush, then Bind): Supabase's *transaction*
  // pooler (port 6543) never answers the Flush, so every query with a text parameter hung until the
  // function timed out. The *session* pooler (port 5432, same host and login) speaks the full protocol.
  client ??= postgres(sessionPooler(url), { prepare: false, max: 2, idle_timeout: 2, max_lifetime: 60, connect_timeout: 10 });
  return client;
}

export function serverSql(): Sql {
  return top;
}
