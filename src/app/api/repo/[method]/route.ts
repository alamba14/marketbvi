// POST /api/repo/<method>  { args: [...], known?: string }  →  { result, version? } | { unchanged: true } | { error }
// Every call: signed-in user → permission check → business rules on Postgres.
// Reads carry a version; when the browser already has that version the answer is just "unchanged" (the browser
// re-asks every 15 s: no orders shipped again, and its screens don't redraw).
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createMarketService } from "@/data/core/service";
import { mockProcessor } from "@/data/mock/cardProcessor";
import { catalogVersion, loadCatalogVersioned } from "@/data/supabase/catalog";
import { pgStore } from "@/data/supabase/pgStore";
import { getCtx } from "@/server/context";
import { holdConnection, serverSql } from "@/server/db";
import { handle, HttpError } from "@/server/handler";
import { catalogReads, isRead } from "@/data/http/cacheable";
import { recordActivity } from "@/server/activity";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ method: string }> }) {
  return holdConnection(() => answer(req, ctx));
}

async function answer(req: Request, { params }: { params: Promise<{ method: string }> }) {
  const { method } = await params;
  try {
    const sql = serverSql();
    // Who is calling and the catalog are independent: fetch both at once.
    const [ctx, body, catVersion] = await Promise.all([
      getCtx(serverSql),
      req.json().catch(() => ({})) as Promise<{ args?: unknown[]; known?: string }>,
      catalogVersion(sql),
    ]);
    if (!ctx) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    // Catalog lists depend only on the catalog, the user and the arguments: if the browser already has this
    // version, don't send ~3 MB of products again (the browser re-asks every 15 s, and keeps it between visits).
    // Answered from the version alone: a fresh server doesn't load 10,000 products just to say "unchanged" (29/12).
    const version = catalogReads.has(method) ? `${catVersion}|${ctx.userId}` : undefined;
    if (version && body.known === version) return NextResponse.json({ unchanged: true });
    const cat = await loadCatalogVersioned(sql, catVersion);
    // Card processor not chosen yet (payment link or US-bank processor): the mock stands in on staging.
    const svc = createMarketService(pgStore(sql), cat.catalog, mockProcessor);
    const result = await handle(svc, ctx, method, Array.isArray(body.args) ? body.args : []);
    if (version) return NextResponse.json({ result: result ?? null, version });
    if (!isRead(method)) {
      // Activity: a change that went through counts as "did something real" for this person.
      await recordActivity(sql, { userId: ctx.userId, kind: "action", what: method });
      return NextResponse.json({ result: result ?? null });
    }
    // Other reads (orders, charges …): the version is a fingerprint of the answer itself.
    const json = JSON.stringify(result ?? null);
    const tag = `h:${createHash("sha1").update(json).digest("base64url")}`;
    if (body.known === tag) return NextResponse.json({ unchanged: true });
    return new NextResponse(`{"result":${json},"version":"${tag}"}`, { headers: { "content-type": "application/json" } });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    // Business-rule refusals (e.g. "Orders for Monday 30/11 have closed") come back as plain errors: show them.
    const message = e instanceof Error ? e.message : "Something went wrong";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
