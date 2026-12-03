// Catalog import, MarketBVI admins only. POST { csv, apply } → preview (apply false) or import (apply true).
// Adds missing vendors, adds/updates products by vendor + SKU, never deletes anything ordered.
import { NextResponse, type NextRequest } from "next/server";
import { parseCsv, planImport } from "@/domain/catalogImport";
import { applyImport } from "@/data/supabase/catalogSql";
import { products as demoProducts } from "@/data/mock/seed";
import { getCtx } from "@/server/context";
import { hasTwoStep } from "@/server/permissions";
import { serverSql } from "@/server/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const ctx = await getCtx(serverSql);
  if (!ctx) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  if (!ctx.memberships.some((m) => m.role === "admin")) return NextResponse.json({ error: "Only MarketBVI admins can import the catalog" }, { status: 403 });
  if (!hasTwoStep(ctx)) return NextResponse.json({ error: "Type your two-step code first." }, { status: 403 });
  try {
    const { csv, apply } = (await req.json()) as { csv: string; apply?: boolean };
    if (!csv || csv.length > 5_000_000) throw new Error("Attach the catalog CSV (up to 5 MB)");
    const plan = planImport(parseCsv(csv));
    if (!plan.products.length) throw new Error("No products found. Is this the products CSV (columns vendor, product, unit_price …)?");
    const existing = new Set((await serverSql().query<{ id: string }>("select id from vendors")).map((v) => v.id));
    const summary = {
      products: plan.products.length,
      byVendor: plan.byVendor,
      newVendors: plan.vendors.filter((v) => !existing.has(v.id)).map((v) => ({ id: v.id, name: v.name, toConfirm: !!v.toConfirm })),
      skipped: plan.skipped,
      flagged: plan.flagged.length,
      flaggedSample: plan.flagged.slice(0, 20),
    };
    if (!apply) return NextResponse.json({ preview: true, ...summary });
    // The 31 demo products go once real ones arrive (never one that an order uses).
    const result = await applyImport(serverSql(), plan, demoProducts.map((p) => p.id));
    return NextResponse.json({ preview: false, ...summary, result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Import failed" }, { status: 400 });
  }
}
