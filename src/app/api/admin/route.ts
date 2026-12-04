// Small admin actions (MarketBVI admins, two-step code): reset someone's two-step code; a property's boat phone.
// POST {action:"resetTwoStep", userId} | {action:"propertyPhone", propertyId, phone}
import { NextResponse, type NextRequest } from "next/server";
import { resetTwoStep, setPropertyPhone } from "@/data/supabase/people";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { hasTwoStep } from "@/server/permissions";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const ctx = await getCtx(serverSql);
  if (!ctx) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  if (!ctx.memberships.some((m) => m.role === "admin")) return NextResponse.json({ error: "Only MarketBVI admins" }, { status: 403 });
  if (!hasTwoStep(ctx)) return NextResponse.json({ error: "Type your two-step code first." }, { status: 403 });
  try {
    const b = (await req.json()) as { action: string; userId?: string; propertyId?: string; phone?: string };
    if (b.action === "resetTwoStep" && b.userId) return NextResponse.json({ removed: await resetTwoStep(serverSql(), b.userId) });
    if (b.action === "propertyPhone" && b.propertyId) {
      await setPropertyPhone(serverSql(), b.propertyId, b.phone ?? "");
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't save" }, { status: 400 });
  }
}
