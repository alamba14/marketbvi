// Scheduled jobs + text alerts: 9:30 rule, card charges at 9:30 pm, retries, 48 h auto-accept, weekly adjustments.
// Called every 5 minutes by Supabase pg_cron (docs/SUPABASE_SETUP.md, step 7) with Authorization: Bearer $CRON_SECRET.
import { NextResponse } from "next/server";
import { createMarketService } from "@/data/core/service";
import { mockProcessor } from "@/data/mock/cardProcessor";
import { loadCatalog } from "@/data/supabase/catalog";
import { pgStore } from "@/data/supabase/pgStore";
import { runAlerts, twilioSender } from "@/server/alerts";
import { serverSql } from "@/server/db";
import { findPhotos } from "@/server/photos";

export const maxDuration = 60;

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const sql = serverSql();
  const svc = createMarketService(pgStore(sql), await loadCatalog(sql), mockProcessor);
  const changed = await svc.runDueJobs(new Date());
  // Text alerts after the jobs (so a 9:30 rule or charge is already in the data). Never breaks the jobs.
  let alerts: unknown = null;
  try {
    alerts = await runAlerts(sql, await loadCatalog(sql), await pgStore(sql).load(), new Date(), twilioSender());
  } catch (e) {
    alerts = { error: e instanceof Error ? e.message : "alerts failed" };
  }
  // Product photos, a few each run (never breaks the jobs).
  let photos: unknown = null;
  try {
    photos = await findPhotos(sql);
  } catch (e) {
    photos = { error: e instanceof Error ? e.message : "photos failed" };
  }
  return NextResponse.json({ ok: true, changed, alerts, photos });
}
