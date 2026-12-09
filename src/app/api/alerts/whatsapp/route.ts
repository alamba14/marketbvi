// WhatsApp templates, MarketBVI admins (two-step code). GET → each template and Meta's answer.
// POST { action: "setup" } → create the missing ones and send them for approval; { action: "refresh" } → ask again.
import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { hasTwoStep } from "@/server/permissions";
import { listTemplates, refreshTemplates, setUpTemplates } from "@/server/whatsapp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function admin() {
  const ctx = await getCtx(serverSql);
  if (!ctx) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  if (!ctx.memberships.some((m) => m.role === "admin")) return NextResponse.json({ error: "Only MarketBVI admins" }, { status: 403 });
  if (!hasTwoStep(ctx)) return NextResponse.json({ error: "Type your two-step code first." }, { status: 403 });
  return null;
}

export async function GET() {
  const no = await admin();
  if (no) return no;
  return NextResponse.json({ templates: await listTemplates(serverSql()), sender: !!process.env.TWILIO_WHATSAPP_FROM });
}

export async function POST(req: NextRequest) {
  const no = await admin();
  if (no) return no;
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  try {
    if (action === "setup") {
      const r = await setUpTemplates(serverSql());
      await refreshTemplates(serverSql());
      return NextResponse.json({ ...r, templates: await listTemplates(serverSql()) });
    }
    if (action === "refresh") {
      await refreshTemplates(serverSql());
      return NextResponse.json({ templates: await listTemplates(serverSql()) });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach Twilio" }, { status: 400 });
  }
}
