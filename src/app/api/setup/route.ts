// Kitchens and vendors setup (MarketBVI admins, two-step code). GET → everything; POST {what, data, isNew} → save.
import { NextResponse, type NextRequest } from "next/server";
import type { PropertySetup, VendorSetup } from "@/domain/setup";
import { listSetup, saveProperty, saveVendor } from "@/data/supabase/setup";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { hasTwoStep } from "@/server/permissions";

export const dynamic = "force-dynamic";

async function admin() {
  const ctx = await getCtx(serverSql);
  if (!ctx) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  if (!ctx.memberships.some((m) => m.role === "admin")) return NextResponse.json({ error: "Only MarketBVI admins" }, { status: 403 });
  if (!hasTwoStep(ctx)) return NextResponse.json({ error: "Type your two-step code first." }, { status: 403 });
  return null;
}

export async function GET() {
  const refused = await admin();
  if (refused) return refused;
  return NextResponse.json(await listSetup(serverSql()));
}

export async function POST(req: NextRequest) {
  const refused = await admin();
  if (refused) return refused;
  try {
    const b = (await req.json()) as { what: "property"; data: PropertySetup; isNew: boolean } | { what: "vendor"; data: VendorSetup; isNew: boolean };
    const saved = b.what === "property" ? await saveProperty(serverSql(), b.data, b.isNew) : await saveVendor(serverSql(), b.data, b.isNew);
    return NextResponse.json({ saved });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't save" }, { status: 400 });
  }
}
