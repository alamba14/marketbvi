// Scheduled jobs: 9:30 rule, card charges at 9:30 pm, retries, 48 h auto-accept, weekly adjustments.
// Called every 5 minutes by Supabase pg_cron (docs/SUPABASE_SETUP.md, step 7) with Authorization: Bearer $CRON_SECRET.
import { NextResponse } from "next/server";
import { createMarketService } from "@/data/core/service";
import { mockProcessor } from "@/data/mock/cardProcessor";
import { loadCatalog } from "@/data/supabase/catalog";
import { pgStore } from "@/data/supabase/pgStore";
import { serverSql } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const sql = serverSql();
  const svc = createMarketService(pgStore(sql), await loadCatalog(sql), mockProcessor);
  const changed = await svc.runDueJobs(new Date());
  return NextResponse.json({ ok: true, changed });
}
