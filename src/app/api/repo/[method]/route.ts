// POST /api/repo/<method>  { args: [...] }  →  { result } | { error }
// Every call: signed-in user → permission check → business rules on Postgres.
import { NextResponse } from "next/server";
import { createMarketService } from "@/data/core/service";
import { mockProcessor } from "@/data/mock/cardProcessor";
import { loadCatalog } from "@/data/supabase/catalog";
import { pgStore } from "@/data/supabase/pgStore";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { handle, HttpError } from "@/server/handler";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ method: string }> }) {
  const { method } = await params;
  try {
    const ctx = await getCtx(serverSql);
    if (!ctx) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const sql = serverSql();
    const body = (await req.json().catch(() => ({}))) as { args?: unknown[] };
    // Card processor not chosen yet (payment link or US-bank processor): the mock stands in on staging.
    const svc = createMarketService(pgStore(sql), await loadCatalog(sql), mockProcessor);
    const result = await handle(svc, ctx, method, Array.isArray(body.args) ? body.args : []);
    return NextResponse.json({ result: result ?? null });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    // Business-rule refusals (e.g. "Orders for Monday 30/11 have closed") come back as plain errors: show them.
    const message = e instanceof Error ? e.message : "Something went wrong";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
