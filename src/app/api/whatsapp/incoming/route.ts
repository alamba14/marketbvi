// Twilio webhook (founder, 20/12): every WhatsApp message or text sent to the alert number arrives here.
// In the Twilio console, set the WhatsApp sender's and the phone number's "A message comes in" to
// https://marketbvi.vercel.app/api/whatsapp/incoming (HTTP POST). Only requests signed with our Twilio auth token
// are accepted. The answer is TwiML: the automatic first reply, or nothing.
import { NextResponse, type NextRequest } from "next/server";
import { holdConnection, serverSql } from "@/server/db";
import { receive, validTwilioSignature } from "@/server/inbox";

export const dynamic = "force-dynamic";

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const twiml = (msg: string | null) =>
  new NextResponse(`<?xml version="1.0" encoding="UTF-8"?><Response>${msg ? `<Message>${xml(msg)}</Message>` : ""}</Response>`, {
    headers: { "content-type": "text/xml" },
  });

/** The address Twilio called, as Twilio signed it (Vercel passes the public host on). */
function publicUrl(req: NextRequest): string {
  if (process.env.TWILIO_WEBHOOK_URL) return process.env.TWILIO_WEBHOOK_URL;
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  return `${proto}://${host}${req.nextUrl.pathname}${req.nextUrl.search}`;
}

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Expected a form" }, { status: 400 });
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") fields[k] = v;
  if (!validTwilioSignature(process.env.TWILIO_AUTH_TOKEN, req.headers.get("x-twilio-signature"), publicUrl(req), fields))
    return NextResponse.json({ error: "Not signed by Twilio" }, { status: 403 });
  return holdConnection(async () => {
    const r = await receive(serverSql(), fields);
    return twiml(r.autoReply);
  });
}
