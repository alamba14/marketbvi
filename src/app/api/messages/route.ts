// Messages inbox, MarketBVI team (order desk, account managers, admins).
// GET → conversations and unread count; GET ?phone=+1… → that conversation (marks it read); GET ?count=1 → unread only.
// POST { phone, text } → answer them (WhatsApp within 24 h of their last message, or by text if they wrote by text).
import { NextResponse, type NextRequest } from "next/server";
import { twilioSender } from "@/server/alerts";
import { getCtx } from "@/server/context";
import { holdConnection, serverSql } from "@/server/db";
import { listConversations, openConversation, reply, unreadCount } from "@/server/inbox";
import { isTeam } from "@/server/permissions";

export const dynamic = "force-dynamic";

async function team() {
  const ctx = await getCtx(serverSql);
  if (!ctx) return { error: NextResponse.json({ error: "Please sign in" }, { status: 401 }) };
  if (!isTeam(ctx)) return { error: NextResponse.json({ error: "Only the MarketBVI team" }, { status: 403 }) };
  return { ctx };
}

export async function GET(req: NextRequest) {
  return holdConnection(async () => {
    const t = await team();
    if (t.error) return t.error;
    const sql = serverSql();
    const p = req.nextUrl.searchParams;
    if (p.get("count")) return NextResponse.json({ unread: await unreadCount(sql) });
    const phone = p.get("phone");
    if (phone) return NextResponse.json(await openConversation(sql, phone));
    return NextResponse.json({ conversations: await listConversations(sql), unread: await unreadCount(sql) });
  });
}

export async function POST(req: NextRequest) {
  return holdConnection(async () => {
    const t = await team();
    if (t.error) return t.error;
    const b = (await req.json().catch(() => ({}))) as { phone?: unknown; text?: unknown };
    if (typeof b.phone !== "string" || typeof b.text !== "string") return NextResponse.json({ error: "Say who and what" }, { status: 400 });
    try {
      const message = await reply(serverSql(), twilioSender(), { phone: b.phone, text: b.text, userId: t.ctx.userId, name: t.ctx.name });
      return NextResponse.json({ message });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't send" }, { status: 409 });
    }
  });
}
