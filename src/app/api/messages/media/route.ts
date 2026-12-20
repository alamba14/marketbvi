// A photo or file someone sent to the alert number, MarketBVI team only. GET ?id=<message>&n=<0…>.
// Fetched from Twilio with our keys (Twilio may require them for media), only from Twilio's own media addresses.
import { type NextRequest, NextResponse } from "next/server";
import { isTwilioMedia } from "@/domain/inbox";
import { getCtx } from "@/server/context";
import { holdConnection, serverSql } from "@/server/db";
import { mediaOf } from "@/server/inbox";
import { isTeam } from "@/server/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const found = await holdConnection(async () => {
    const ctx = await getCtx(serverSql);
    if (!ctx) return { error: NextResponse.json({ error: "Please sign in" }, { status: 401 }) };
    if (!isTeam(ctx)) return { error: NextResponse.json({ error: "Only the MarketBVI team" }, { status: 403 }) };
    const m = await mediaOf(serverSql(), req.nextUrl.searchParams.get("id") ?? "", Number(req.nextUrl.searchParams.get("n")) || 0);
    return m && isTwilioMedia(m.url) ? { m } : { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  });
  if ("error" in found) return found.error;
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const res = await fetch(found.m.url, { headers: sid && token ? { authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` } : {} });
  if (!res.ok || !res.body) return NextResponse.json({ error: "Twilio didn't give the file" }, { status: 502 });
  return new NextResponse(res.body, {
    headers: { "content-type": res.headers.get("content-type") ?? found.m.type, "cache-control": "private, max-age=3600" },
  });
}
