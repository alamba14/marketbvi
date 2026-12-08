// Price rises over 20% made by vendors in the last 7 days (order desk and admins): a typo, or worth telling kitchens.
import { NextResponse } from "next/server";
import { recentBigRises } from "@/data/supabase/vendorProducts";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getCtx(serverSql);
  if (!ctx) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  if (!ctx.memberships.some((m) => m.role === "admin" || m.role === "order_desk")) return NextResponse.json({ error: "MarketBVI team only" }, { status: 403 });
  return NextResponse.json({ rises: await recentBigRises(serverSql()) });
}
