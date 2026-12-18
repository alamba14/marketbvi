// Texts sent, for MarketBVI admins (two-step code). GET → the last 100. POST → a test text to yourself.
import { NextResponse } from "next/server";
import { sendTest, twilioSender } from "@/server/alerts";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { hasTwoStep } from "@/server/permissions";

export const dynamic = "force-dynamic";

async function admin() {
  const ctx = await getCtx(serverSql);
  if (!ctx) return { error: NextResponse.json({ error: "Please sign in" }, { status: 401 }) };
  if (!ctx.memberships.some((m) => m.role === "admin")) return { error: NextResponse.json({ error: "Only MarketBVI admins" }, { status: 403 }) };
  if (!hasTwoStep(ctx)) return { error: NextResponse.json({ error: "Type your two-step code first." }, { status: 403 }) };
  return { ctx };
}

export async function GET() {
  const a = await admin();
  if (a.error) return a.error;
  const rows = await serverSql().query(
    "select id, created_at, kind, name, phone, channel, body, status, error from alerts order by created_at desc limit 100",
  );
  return NextResponse.json({ configured: !!twilioSender(), alerts: rows });
}

/** POST {} → a test to yourself; POST {userId} → a test to that person's phone (People and access, 18/12). */
export async function POST(req: Request) {
  const a = await admin();
  if (a.error) return a.error;
  try {
    const body = (await req.json().catch(() => ({}))) as { userId?: string };
    return NextResponse.json({ message: await sendTest(serverSql(), body.userId || a.ctx!.userId, twilioSender()) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't send" }, { status: 400 });
  }
}
