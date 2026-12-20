// Automatic product sync (founder 20/12). GET ?vendorId=… → the vendor's sync (or null).
// POST { vendorId, action }: check {kind, address} (read and compare, nothing saved) · connect {kind, address, removeMissing}
// · syncNow · applyHeld {removeMissing} · dismissHeld · disconnect. Who: the vendor's office, the order desk, admins.
import { NextResponse, type NextRequest } from "next/server";
import type { SyncKind } from "@/domain/productSync";
import { planSummary } from "@/domain/vendorSheet";
import { vendorProducts } from "@/data/supabase/vendorProducts";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { applyHeld, connectSync, disconnectSync, dismissHeld, getSync, normalizeSource, readPlan, runSync } from "@/server/productSync";
import { productAccess } from "@/server/vendorAccess";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });
const kindOf = (k: unknown): SyncKind | null => (k === "shopify" || k === "sheet" ? k : null);

async function vendorOf(vendorId: string) {
  const [v] = await serverSql().query<{ id: string; short: string; name: string }>("select id, short, name from vendors where id = $1", [vendorId]);
  return v;
}

export async function GET(req: NextRequest) {
  const ctx = await getCtx(serverSql);
  if (!ctx) return err("Please sign in", 401);
  const vendorId = req.nextUrl.searchParams.get("vendorId") ?? "";
  if (productAccess(ctx, vendorId) !== "office") return err("Only the vendor's office can see its sync", 403);
  return NextResponse.json({ sync: await getSync(serverSql(), vendorId) });
}

export async function POST(req: NextRequest) {
  const ctx = await getCtx(serverSql);
  if (!ctx) return err("Please sign in", 401);
  const b = (await req.json().catch(() => ({}))) as { vendorId?: string; action?: string; kind?: string; address?: string; removeMissing?: boolean; tradePrices?: boolean };
  const vendorId = b.vendorId ?? "";
  if (productAccess(ctx, vendorId) !== "office") return err("Only the vendor's office can change its sync", 403);
  const v = await vendorOf(vendorId);
  if (!v) return err("Unknown vendor", 404);
  const sql = serverSql();
  const who = { userId: ctx.userId, name: ctx.name };
  try {
    switch (b.action) {
      case "check":
      case "connect": {
        const kind = kindOf(b.kind);
        if (!kind || !b.address?.trim()) return err(kind === "shopify" ? "Type your shop's web address" : "Paste the spreadsheet link");
        const src = normalizeSource(kind, b.address);
        if (b.action === "check") {
          const plan = await readPlan(src, await vendorProducts(sql, vendorId), v);
          return NextResponse.json({ source: src, ...planSummary(plan) });
        }
        // Founder 20/12: a shop's prices may be its walk-in prices; only the vendor's trade prices may reach kitchens.
        if (b.tradePrices !== true) return err("Tick that these are the prices you charge hotels and restaurants");
        return NextResponse.json({ ...(await connectSync(sql, v, src, who, !!b.removeMissing)), sync: await getSync(sql, vendorId) });
      }
      case "syncNow":
        return NextResponse.json({ sync: await runSync(sql, v) });
      case "applyHeld":
        return NextResponse.json({ ...(await applyHeld(sql, vendorId, who, !!b.removeMissing)), sync: await getSync(sql, vendorId) });
      case "dismissHeld":
        await dismissHeld(sql, vendorId);
        return NextResponse.json({ sync: await getSync(sql, vendorId) });
      case "disconnect":
        await disconnectSync(sql, vendorId);
        return NextResponse.json({ sync: await getSync(sql, vendorId) });
      default:
        return err("Unknown action");
    }
  } catch (e) {
    return err(e instanceof Error ? e.message : "Couldn't reach it. Try again in a minute.");
  }
}
