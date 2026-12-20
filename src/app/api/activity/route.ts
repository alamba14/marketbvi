// Activity. POST { path, device, standalone } or { search, found, device, standalone } → written down for the signed-in person.
// GET ?days=7 → the Activity screen, MarketBVI admins only.
import { NextResponse, type NextRequest } from "next/server";
import { buildActivity, cleanSearch, screenOf } from "@/domain/activity";
import { getCtx } from "@/server/context";
import { holdConnection, serverSql } from "@/server/db";
import { loadActivity, recordActivity } from "@/server/activity";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return holdConnection(async () => {
    const ctx = await getCtx(serverSql);
    if (!ctx) return NextResponse.json({ ok: false }, { status: 401 });
    const b = (await req.json().catch(() => ({}))) as { path?: unknown; search?: unknown; found?: unknown; device?: unknown; standalone?: unknown };
    const device = b.device === "phone" || b.device === "computer" ? b.device : null;
    const standalone = b.standalone === true;
    const screen = typeof b.path === "string" ? screenOf(b.path) : null;
    const search = typeof b.search === "string" ? cleanSearch(b.search) : null;
    if (!screen && !search) return NextResponse.json({ ok: false }, { status: 400 });
    await recordActivity(serverSql(), screen ? { userId: ctx.userId, kind: "screen", what: screen, device, standalone } : { userId: ctx.userId, kind: b.found === true ? "search" : "search_none", what: search!, device, standalone });
    return NextResponse.json({ ok: true });
  });
}

export async function GET(req: NextRequest) {
  return holdConnection(async () => {
    const ctx = await getCtx(serverSql);
    if (!ctx) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    if (!ctx.memberships.some((m) => m.role === "admin")) return NextResponse.json({ error: "Only MarketBVI admins can see activity" }, { status: 403 });
    const days = [1, 7, 30].includes(Number(req.nextUrl.searchParams.get("days"))) ? Number(req.nextUrl.searchParams.get("days")) : 7;
    try {
      return NextResponse.json(buildActivity({ ...(await loadActivity(serverSql(), days)), days }));
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't load activity" }, { status: 500 });
    }
  });
}
