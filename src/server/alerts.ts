// Sends the text alerts that are due (server only). Called by the 5-minute job.
// What is due is decided in src/domain/alerts.ts; here: who has a phone, never twice, daily cap, send, log.
import { alertsDue, type AlertIntent, type Audience } from "@/domain/alerts";
import { alertSettings } from "@/domain/settings";
import { waVariables } from "@/domain/whatsapp";
import type { Catalog, DB } from "@/data/core/store";
import type { Sql } from "@/data/supabase/pgStore";
import type { Role } from "@/domain/types";
import { approvedTemplates } from "./whatsapp";

export type Channel = "sms" | "whatsapp";
/** An approved WhatsApp template and its two values (src/domain/whatsapp.ts). */
export interface WaTemplateUse {
  contentSid: string;
  variables: Record<string, string>;
}
export interface Sender {
  send(to: string, channel: Channel, body: string, template?: WaTemplateUse): Promise<{ id: string }>;
}

/** Twilio, called directly (no extra package). Null until the keys are in Vercel. */
export function twilioSender(env: Record<string, string | undefined> = process.env): Sender | null {
  const sid = env.TWILIO_ACCOUNT_SID;
  const token = env.TWILIO_AUTH_TOKEN;
  // +1… number, or a Messaging Service SID (MG…). Typed as "+1 (629) 567-3819" is fine: spaces and brackets are dropped.
  const tidy = (v: string | undefined) => (v && !/^MG/i.test(v.trim()) ? v.replace(/[^\d+]/g, "") : v?.trim());
  const from = tidy(env.TWILIO_FROM);
  const waFrom = tidy(env.TWILIO_WHATSAPP_FROM);
  if (!sid || !token || !from) return null;
  return {
    async send(to, channel, body, template) {
      const form = new URLSearchParams({ To: channel === "whatsapp" ? `whatsapp:${to}` : to });
      // WhatsApp with an approved template: its id and values instead of the text (Meta's rule for starting a conversation).
      if (channel === "whatsapp" && template) {
        form.set("ContentSid", template.contentSid);
        form.set("ContentVariables", JSON.stringify(template.variables));
      } else form.set("Body", body);
      if (channel === "whatsapp") form.set("From", `whatsapp:${waFrom || from}`);
      else if (from.startsWith("MG")) form.set("MessagingServiceSid", from);
      else form.set("From", from);
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST",
        headers: { authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
        body: form,
      });
      const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
      if (!res.ok) throw new Error(json.message ?? `Twilio ${res.status}`);
      return { id: json.sid ?? "" };
    },
  };
}

interface Recipient {
  userId: string;
  name: string;
  phone: string;
  channel: Channel;
  role: Role;
  propertyId: string | null;
  vendorId: string | null;
}

const TEAM: Role[] = ["order_desk", "account_manager", "admin"];
function matches(r: Recipient, to: Audience): boolean {
  if (to.kind === "team") return TEAM.includes(r.role);
  if (to.kind === "drivers") return r.role === "driver";
  if (to.kind === "vendor") return r.vendorId === to.vendorId && to.roles.includes(r.role);
  return r.propertyId === to.propertyId && to.roles.includes(r.role);
}

async function recipients(sql: Sql): Promise<Recipient[]> {
  const rows = await sql.query<{ user_id: string; name: string; phone: string; alert_channel: Channel; role: Role; property_id: string | null; vendor_id: string | null }>(
    `select p.user_id, p.name, p.phone, p.alert_channel, m.role, m.property_id, m.vendor_id
       from people p join memberships m on m.user_id = p.user_id
      where p.phone is not null and p.alert_channel <> 'off'`,
  );
  return rows.map((r) => ({ userId: r.user_id, name: r.name, phone: r.phone, channel: r.alert_channel, role: r.role, propertyId: r.property_id, vendorId: r.vendor_id }));
}

/**
 * Send one alert to one person. WhatsApp: the approved template for this kind if there is one, otherwise a plain
 * message (works in Twilio's sandbox and within 24 h of the person's last message). If WhatsApp refuses, the same
 * words go by text (SMS), so nobody misses an alert; the log says so.
 */
async function deliver(sender: Sender, r: Pick<Recipient, "phone" | "channel">, a: AlertIntent, templates: Map<string, string>, s = alertSettings) {
  if (r.channel !== "whatsapp") return { ...(await sender.send(r.phone, "sms", a.text)), channel: "sms" as Channel, note: undefined };
  const sid = templates.get(a.kind);
  try {
    const out = await sender.send(r.phone, "whatsapp", a.text, sid ? { contentSid: sid, variables: waVariables(a.text) } : undefined);
    return { ...out, channel: "whatsapp" as Channel, note: undefined };
  } catch (e) {
    if (!s.whatsappFallbackToSms) throw e;
    const why = e instanceof Error ? e.message : "WhatsApp refused";
    const out = await sender.send(r.phone, "sms", a.text);
    return { ...out, channel: "sms" as Channel, note: `WhatsApp didn't go (${why}); sent by text instead` };
  }
}

/** Record a text in the log. */
async function log(sql: Sql, a: AlertIntent, r: Pick<Recipient, "userId" | "name" | "phone" | "channel">, status: "sent" | "failed" | "off", error?: string, providerId?: string) {
  await sql.query(
    `insert into alerts (kind, keys, user_id, name, phone, channel, body, status, error, provider_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [a.kind, a.keys, r.userId, r.name, r.phone, r.channel, a.text, status, error ?? null, providerId ?? null],
  );
}

export async function runAlerts(sql: Sql, catalog: Catalog, db: DB, now: Date, sender: Sender | null, s = alertSettings): Promise<{ texts: number; off: number; failed: number }> {
  const sent = new Set((await sql.query<{ key: string }>("select key from alert_keys where created_at > now() - interval '14 days'")).map((r) => r.key));
  const intents = alertsDue({ now, orders: db.orders, vendorOrders: db.vendorOrders, problems: db.problems, payRuns: db.payRuns, properties: catalog.properties, vendors: catalog.vendors }, sent, s);
  const result = { texts: 0, off: 0, failed: 0 };
  if (!intents.length) return result;
  const people = await recipients(sql);
  const today = await sql.query<{ user_id: string; n: number }>(
    "select user_id, count(*)::int as n from alerts where status = 'sent' and created_at > now() - interval '24 hours' group by user_id",
  );
  const count = new Map(today.map((r) => [r.user_id, r.n]));
  const templates = await approvedTemplates(sql);

  for (const a of intents) {
    // Claim the keys first: if another run got there, skip (never twice).
    const claimed = await sql.query<{ key: string }>(
      "insert into alert_keys (key) select unnest($1::text[]) on conflict do nothing returning key",
      [a.keys],
    );
    if (!claimed.length) continue;
    const to = [...new Map(people.filter((r) => matches(r, a.to)).map((r) => [r.userId, r])).values()];
    for (const r of to) {
      if ((count.get(r.userId) ?? 0) >= s.maxPerPersonPerDay) {
        await log(sql, a, r, "off", "Daily limit reached");
        result.off++;
        continue;
      }
      if (!sender) {
        await log(sql, a, r, "off", "Texts not set up yet");
        result.off++;
        continue;
      }
      try {
        const { id, channel, note } = await deliver(sender, r, a, templates, s);
        await log(sql, a, { ...r, channel }, "sent", note, id);
        count.set(r.userId, (count.get(r.userId) ?? 0) + 1);
        result.texts++;
      } catch (e) {
        await log(sql, a, r, "failed", e instanceof Error ? e.message : "Couldn't send");
        result.failed++;
      }
    }
  }
  return result;
}

/** One test text to the signed-in admin's own phone, or to someone else's (People and access, 18/12), logged like the others. */
export async function sendTest(sql: Sql, userId: string, sender: Sender | null): Promise<string> {
  const [p] = await sql.query<{ name: string; phone: string | null; alert_channel: Channel | "off" }>("select name, phone, alert_channel from people where user_id = $1", [userId]);
  if (!p?.phone) throw new Error("Add the phone number in People and access first");
  const channel: Channel = p.alert_channel === "whatsapp" ? "whatsapp" : "sms";
  const a: AlertIntent = { kind: "test", keys: [], to: { kind: "team" }, text: `MarketBVI: hi ${p.name.split(" ")[0]}, this is a test message. Your order alerts will arrive here.` };
  if (!sender) {
    await log(sql, a, { userId, name: p.name, phone: p.phone, channel }, "off", "Texts not set up yet");
    return "Texts aren't set up yet (Twilio keys missing). Logged only.";
  }
  try {
    const sent = await deliver(sender, { phone: p.phone, channel }, a, await approvedTemplates(sql));
    await log(sql, a, { userId, name: p.name, phone: p.phone, channel: sent.channel }, "sent", sent.note, sent.id);
    return sent.note ? `Sent to ${p.phone} by text: ${sent.note}.` : `Sent to ${p.phone} by ${sent.channel === "whatsapp" ? "WhatsApp" : "text"}.`;
  } catch (e) {
    await log(sql, a, { userId, name: p.name, phone: p.phone, channel }, "failed", e instanceof Error ? e.message : "Couldn't send");
    throw e;
  }
}
