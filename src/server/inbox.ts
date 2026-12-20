// Messages inbox (founder, 20/12), server only. Twilio posts every reply to the alert number to
// /api/whatsapp/incoming; it's checked, matched to the person and their last alert, and saved. The order desk
// reads and answers in /team/messages. Rules in src/domain/inbox.ts.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cleanReply, conversations, orderOfKeys, parseFrom, replyWindow, shouldAutoReply, type Conversation, type InboxMessage } from "@/domain/inbox";
import { inboxSettings } from "@/domain/settings";
import type { Sql } from "@/data/supabase/pgStore";
import type { Sender } from "./alerts";

/**
 * Twilio signs each webhook: HMAC-SHA1 (auth token) of the full address followed by every posted field, sorted by
 * name, as name+value; base64. Anything without a matching signature is refused.
 */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params).sort().reduce((s, k) => s + k + params[k], url);
  return createHmac("sha1", authToken).update(Buffer.from(data, "utf-8")).digest("base64");
}

export function validTwilioSignature(authToken: string | undefined, signature: string | null, url: string, params: Record<string, string>): boolean {
  if (!authToken || !signature) return false;
  const want = Buffer.from(twilioSignature(authToken, url, params));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

interface Row {
  id: string | number;
  created_at: string | Date;
  direction: "in" | "out";
  channel: "whatsapp" | "sms";
  phone: string;
  name: string | null;
  body: string;
  media: { url: string; type: string }[] | string;
  sent_by_name: string | null;
  status: "received" | "sent" | "failed";
  error: string | null;
  read_at: string | Date | null;
  alert_kind: string | null;
  alert_body: string | null;
  alert_keys: string[] | null;
}

const iso = (d: string | Date) => new Date(d).toISOString();
function toMessage(r: Row): InboxMessage {
  return {
    id: String(r.id),
    createdAt: iso(r.created_at),
    direction: r.direction,
    channel: r.channel,
    phone: r.phone,
    name: r.name,
    body: r.body,
    media: typeof r.media === "string" ? JSON.parse(r.media) : r.media,
    sentByName: r.sent_by_name,
    status: r.status,
    error: r.error,
    readAt: r.read_at ? iso(r.read_at) : null,
    inReplyTo: r.alert_kind ? { kind: r.alert_kind, body: r.alert_body ?? "", orderId: orderOfKeys(r.alert_keys ?? []) } : null,
  };
}

const SELECT = `select m.id, m.created_at, m.direction, m.channel, m.phone, m.name, m.body, m.media, m.sent_by_name, m.status, m.error, m.read_at,
                       a.kind as alert_kind, a.body as alert_body, a.keys as alert_keys
                  from inbox_messages m left join alerts a on a.id = m.in_reply_to`;

/** Twilio's posted fields for one incoming message. */
export type IncomingFields = Record<string, string>;

/**
 * Save one incoming message (WhatsApp or text). Returns the automatic answer to send back in the webhook's reply,
 * if one is due, already saved as an outgoing message. The same Twilio message twice is saved once.
 */
export async function receive(sql: Sql, f: IncomingFields, now = new Date(), s = inboxSettings): Promise<{ saved: boolean; autoReply: string | null }> {
  const from = parseFrom(f.From ?? "");
  if (!from) return { saved: false, autoReply: null };
  const [person] = await sql.query<{ user_id: string; name: string }>("select user_id, name from people where phone = $1 order by last_seen desc limit 1", [from.phone]);
  const [alert] = await sql.query<{ id: string | number }>(
    `select id from alerts where phone = $1 and status = 'sent' and created_at > $2 order by created_at desc limit 1`,
    [from.phone, new Date(now.getTime() - s.linkAlertHours * 3600_000).toISOString()],
  );
  const media = Array.from({ length: Math.min(10, Number(f.NumMedia) || 0) }, (_, i) => ({ url: f[`MediaUrl${i}`], type: f[`MediaContentType${i}`] || "application/octet-stream" })).filter((m) => m.url);
  const inserted = await sql.query<{ id: string }>(
    `insert into inbox_messages (created_at, direction, channel, phone, user_id, name, body, media, provider_id, in_reply_to, status)
     values ($1, 'in', $2, $3, $4, $5, $6, $7::jsonb, $8, $9, 'received')
     on conflict (provider_id) do nothing returning id`,
    [now.toISOString(), from.channel, from.phone, person?.user_id ?? null, person?.name ?? (f.ProfileName?.trim() || null), (f.Body ?? "").slice(0, 4000), JSON.stringify(media), f.MessageSid || null, alert?.id ?? null],
  );
  if (!inserted.length) return { saved: false, autoReply: null };

  const [lastOut] = await sql.query<{ at: string | Date }>("select max(created_at) as at from inbox_messages where phone = $1 and direction = 'out'", [from.phone]);
  if (!shouldAutoReply(lastOut?.at ? iso(lastOut.at) : null, now, s)) return { saved: true, autoReply: null };
  await sql.query(
    `insert into inbox_messages (created_at, direction, channel, phone, user_id, name, body, sent_by_name, status) values ($1, 'out', $2, $3, $4, $5, $6, 'Automatic reply', 'sent')`,
    [now.toISOString(), from.channel, from.phone, person?.user_id ?? null, person?.name ?? null, s.autoReply],
  );
  return { saved: true, autoReply: s.autoReply };
}

/** The Messages screen: every conversation, unread first. */
export async function listConversations(sql: Sql, now = new Date()): Promise<Conversation[]> {
  const rows = await sql.query<Row>(`${SELECT} where m.created_at > now() - interval '90 days' order by m.created_at desc, m.id desc limit 2000`);
  return conversations(rows.map(toMessage), now);
}

/** One conversation, oldest first, and marks its replies read. */
export async function openConversation(sql: Sql, phone: string, now = new Date()): Promise<{ messages: InboxMessage[] } & ReturnType<typeof replyWindow>> {
  const rows = await sql.query<Row>(`${SELECT} where m.phone = $1 order by m.created_at asc, m.id asc limit 500`, [phone]);
  await sql.query("update inbox_messages set read_at = $2 where phone = $1 and direction = 'in' and read_at is null", [phone, now.toISOString()]);
  const messages = rows.map(toMessage);
  return { messages, ...replyWindow(messages, now) };
}

export async function unreadCount(sql: Sql): Promise<number> {
  const [r] = await sql.query<{ n: number }>("select count(*)::int as n from inbox_messages where direction = 'in' and read_at is null");
  return r?.n ?? 0;
}

/** The order desk answers: the same way the person last wrote. WhatsApp only within its 24-hour window. */
export async function reply(sql: Sql, sender: Sender | null, a: { phone: string; text: string; userId: string; name: string }, now = new Date()): Promise<InboxMessage> {
  const text = cleanReply(a.text);
  if (!text) throw new Error(`Write an answer (up to ${inboxSettings.maxReplyLength} letters).`);
  const rows = await sql.query<Row>(`${SELECT} where m.phone = $1 order by m.created_at desc, m.id desc limit 50`, [a.phone]);
  if (!rows.length) throw new Error("No conversation with this number.");
  const w = replyWindow(rows.map(toMessage), now);
  if (!w.canReply) throw new Error("WhatsApp closed this chat: it's more than 24 hours since their last message. Call them, or wait until they write again.");
  if (!sender) throw new Error("Texts aren't set up yet (Twilio keys missing).");
  const [person] = await sql.query<{ user_id: string | null; name: string | null }>(
    "select user_id, name from inbox_messages where phone = $1 and direction = 'in' order by created_at desc limit 1",
    [a.phone],
  );
  let status: "sent" | "failed" = "sent";
  let error: string | null = null;
  let providerId: string | null = null;
  try {
    providerId = (await sender.send(a.phone, w.channel, text)).id || null;
  } catch (e) {
    status = "failed";
    error = e instanceof Error ? e.message : "Couldn't send";
  }
  const [saved] = await sql.query<{ id: string }>(
    `insert into inbox_messages (created_at, direction, channel, phone, user_id, name, body, provider_id, sent_by, sent_by_name, status, error)
     values ($1, 'out', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
    [now.toISOString(), w.channel, a.phone, person?.user_id ?? null, person?.name ?? null, text, providerId, a.userId, a.name, status, error],
  );
  if (status === "failed") throw new Error(`Not sent: ${error}`);
  const [row] = await sql.query<Row>(`${SELECT} where m.id = $1`, [saved.id]);
  return toMessage(row);
}

/** A photo or file someone sent: its Twilio address and type, if the message has it. */
export async function mediaOf(sql: Sql, id: string, n: number): Promise<{ url: string; type: string } | null> {
  if (!/^\d+$/.test(id)) return null;
  const [r] = await sql.query<{ media: { url: string; type: string }[] | string }>("select media from inbox_messages where id = $1", [id]);
  if (!r) return null;
  const media = typeof r.media === "string" ? JSON.parse(r.media) : r.media;
  return media[n] ?? null;
}
