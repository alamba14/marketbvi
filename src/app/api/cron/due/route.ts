// Scheduled jobs + text alerts: no-answer rule, card charges at 3 pm, retries, 48 h auto-accept, weekly adjustments.
// Called every 5 minutes by Supabase pg_cron (docs/SUPABASE_SETUP.md, step 7) with Authorization: Bearer $CRON_SECRET.
import { NextResponse } from "next/server";
import { createMarketService } from "@/data/core/service";
import { mockProcessor } from "@/data/mock/cardProcessor";
import { loadCatalog } from "@/data/supabase/catalog";
import { pgStore } from "@/data/supabase/pgStore";
import { runAlerts, twilioSender } from "@/server/alerts";
import { serverSql } from "@/server/db";
import { findPhotos } from "@/server/photos";
import { dueSyncs, runSync } from "@/server/productSync";
import { suggestPhotos } from "@/server/photoSuggest";
import { refreshTemplates } from "@/server/whatsapp";

export const maxDuration = 60;

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const started = Date.now();
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const sql = serverSql();
  const svc = createMarketService(pgStore(sql), await loadCatalog(sql), mockProcessor);
  const changed = await svc.runDueJobs(new Date());
  // Text alerts after the jobs (so a no-answer rule or charge is already in the data). Never breaks the jobs.
  let alerts: unknown = null;
  try {
    alerts = await runAlerts(sql, await loadCatalog(sql), await pgStore(sql).load(), new Date(), twilioSender());
  } catch (e) {
    alerts = { error: e instanceof Error ? e.message : "alerts failed" };
  }
  // Product sync from vendors' own systems: each morning, one or two vendors per run (never breaks the jobs).
  let syncs: unknown = null;
  try {
    const due = await dueSyncs(sql);
    const done: string[] = [];
    for (const v of due) {
      if (Date.now() - started > 25_000) break;
      const s = await runSync(sql, v);
      done.push(`${v.id}: ${s.lastStatus}`);
    }
    syncs = done;
  } catch (e) {
    syncs = { error: e instanceof Error ? e.message : "sync failed" };
  }
  // Product photos, a few each run (never breaks the jobs).
  let photos: unknown = null;
  try {
    photos = await findPhotos(sql, 60, Math.max(3_000, Math.min(30_000, 48_000 - (Date.now() - started))));
  } catch (e) {
    photos = { error: e instanceof Error ? e.message : "photos failed" };
  }
  // WhatsApp templates waiting for Meta: ask again at the top of each hour (12 quick calls at most).
  if (new Date().getUTCMinutes() < 5 && process.env.TWILIO_ACCOUNT_SID)
    await refreshTemplates(sql).catch(() => 0);
  // Photos by name: a few searches with the time left (Open Food Facts: ~10 searches a minute).
  let byName: unknown = null;
  try {
    const left = 52_000 - (Date.now() - started);
    if (left > 15_000) byName = await suggestPhotos(sql, left);
  } catch (e) {
    byName = { error: e instanceof Error ? e.message : "photos by name failed" };
  }
  return NextResponse.json({ ok: true, changed, alerts, syncs, photos, byName });
}
