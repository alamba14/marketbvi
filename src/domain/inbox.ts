// Messages inbox (founder, 20/12): replies to the alert number, grouped into one conversation per phone.
// Pure: the server saves and sends (src/server/inbox.ts), the screen is /team/messages.
import { inboxSettings } from "./settings";

export type InboxChannel = "whatsapp" | "sms";

export interface InboxMessage {
  id: string;
  createdAt: string;
  direction: "in" | "out";
  channel: InboxChannel;
  phone: string;
  name: string | null;
  body: string;
  media: { url: string; type: string }[];
  sentByName: string | null;
  status: "received" | "sent" | "failed";
  error: string | null;
  readAt: string | null;
  /** The alert this message answers (in only). */
  inReplyTo: { kind: string; body: string; orderId: string | null } | null;
}

export interface Conversation {
  phone: string;
  name: string | null;
  last: InboxMessage;
  unread: number;
  /** Channel of the person's last message: answers go back the same way. */
  channel: InboxChannel;
  /** WhatsApp only allows a free answer within 24 h of their last message. */
  canReply: boolean;
  /** When WhatsApp's window closes (WhatsApp only). */
  windowEndsAt: string | null;
}

const HOUR = 3600_000;

/** "whatsapp:+12843401234" → { channel: "whatsapp", phone: "+12843401234" }; "+12843401234" → sms. */
export function parseFrom(from: string): { channel: InboxChannel; phone: string } | null {
  const wa = from.startsWith("whatsapp:");
  const phone = (wa ? from.slice(9) : from).trim();
  return /^\+\d{8,15}$/.test(phone) ? { channel: wa ? "whatsapp" : "sms", phone } : null;
}

/** The order an alert was about, from its keys ("new_order:MB-3001-RW", "changes_reminder:MB-3001:2026-12-01"). */
export function orderOfKeys(keys: string[]): string | null {
  for (const k of keys) {
    const m = k.match(/\bMB-\d+/);
    if (m) return m[0];
  }
  return null;
}

/** Whether the order desk can answer now: always by text; by WhatsApp within the window after their last message. */
export function replyWindow(msgs: InboxMessage[], now: Date, s = inboxSettings): { channel: InboxChannel; canReply: boolean; windowEndsAt: string | null } {
  const lastIn = msgs.filter((m) => m.direction === "in").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const channel = lastIn?.channel ?? "whatsapp";
  if (channel === "sms") return { channel, canReply: true, windowEndsAt: null };
  if (!lastIn) return { channel, canReply: false, windowEndsAt: null };
  const ends = new Date(Date.parse(lastIn.createdAt) + s.whatsappWindowHours * HOUR);
  return { channel, canReply: now < ends, windowEndsAt: ends.toISOString() };
}

/** One conversation per phone, newest first; unread replies counted. */
export function conversations(msgs: InboxMessage[], now: Date, s = inboxSettings): Conversation[] {
  const by = new Map<string, InboxMessage[]>();
  for (const m of msgs) by.set(m.phone, [...(by.get(m.phone) ?? []), m]);
  return [...by.entries()]
    .map(([phone, list]) => {
      const sorted = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id));
      const name = sorted.find((m) => m.direction === "in" && m.name)?.name ?? sorted.find((m) => m.name)?.name ?? null;
      return {
        phone,
        name,
        last: sorted[0],
        unread: list.filter((m) => m.direction === "in" && !m.readAt).length,
        ...replyWindow(list, now, s),
      };
    })
    .sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0) || b.last.createdAt.localeCompare(a.last.createdAt));
}

/** Send the automatic first answer? Only if nobody (person or machine) wrote to them in the quiet hours. */
export function shouldAutoReply(lastOutAt: string | null, now: Date, s = inboxSettings): boolean {
  if (!s.autoReply) return false;
  return !lastOutAt || now.getTime() - Date.parse(lastOutAt) >= s.autoReplyQuietHours * HOUR;
}

/** An answer the order desk can send: trimmed, not empty, not too long. */
export function cleanReply(text: string, s = inboxSettings): string | null {
  const t = text.trim();
  return t && t.length <= s.maxReplyLength ? t : null;
}

/** Twilio's media addresses only (so the app never fetches anything else with the Twilio keys). */
export function isTwilioMedia(url: string): boolean {
  return /^https:\/\/api\.twilio\.com\/2010-04-01\/Accounts\/AC[0-9a-f]{32}\/Messages\/(MM|SM)[0-9a-f]{32}\/Media\/ME[0-9a-f]{32}$/i.test(url);
}
