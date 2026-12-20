import { describe, expect, it } from "vitest";
import { setContact } from "@/data/supabase/people";
import { freshDb } from "@/data/supabase/testDb";
import { conversations, isTwilioMedia, orderOfKeys, parseFrom, replyWindow, shouldAutoReply } from "@/domain/inbox";
import { inboxSettings } from "@/domain/settings";
import type { Sender } from "./alerts";
import { listConversations, mediaOf, openConversation, receive, reply, twilioSignature, unreadCount, validTwilioSignature } from "./inbox";

const CHEF = "00000000-0000-4000-8000-000000000011";
const DESK = "00000000-0000-4000-8000-000000000012";

async function setup() {
  const { sql } = await freshDb({ seed: false });
  await sql.query("insert into auth.users (id, email) values ($1, 'c@x.com'), ($2, 'd@x.com')", [CHEF, DESK]);
  await sql.query("insert into people (user_id, email, name) values ($1, 'c@x.com', 'Chef Marco'), ($2, 'd@x.com', 'Desk Dana')", [CHEF, DESK]);
  await setContact(sql, { userId: CHEF, phone: "+1 284 999 0000", channel: "whatsapp" });
  return sql;
}

describe("Twilio signatures", () => {
  // Twilio's own documented example.
  const url = "https://mycompany.com/myapp.php?foo=1&bar=2";
  const params = { CallSid: "CA1234567890ABCDE", Caller: "+12349013030", Digits: "1234", From: "+12349013030", To: "+18005551212" };
  it("matches Twilio's published example", () => {
    expect(twilioSignature("12345", url, params)).toBe("0/KCTR6DLpKmkAf8muzZqo1nDgQ=");
  });
  it("refuses a missing, wrong or unsigned request", () => {
    expect(validTwilioSignature("12345", "0/KCTR6DLpKmkAf8muzZqo1nDgQ=", url, params)).toBe(true);
    expect(validTwilioSignature("12345", "0/KCTR6DLpKmkAf8muzZqo1nDgQ=", url, { ...params, Digits: "9" })).toBe(false);
    expect(validTwilioSignature("12345", null, url, params)).toBe(false);
    expect(validTwilioSignature(undefined, "x", url, params)).toBe(false);
  });
});

describe("inbox rules", () => {
  it("reads who wrote and how", () => {
    expect(parseFrom("whatsapp:+12849990000")).toEqual({ channel: "whatsapp", phone: "+12849990000" });
    expect(parseFrom("+12849990000")).toEqual({ channel: "sms", phone: "+12849990000" });
    expect(parseFrom("whatsapp:hello")).toBeNull();
  });
  it("finds the order an alert was about", () => {
    expect(orderOfKeys(["new_order:MB-3001-RW", "new_order:MB-3002-RW"])).toBe("MB-3001");
    expect(orderOfKeys(["changes_reminder:MB-42:2026-12-01"])).toBe("MB-42");
    expect(orderOfKeys(["driver_run:2026-12-21"])).toBeNull();
  });
  it("auto-replies once per quiet period", () => {
    const now = new Date("2026-12-21T14:00:00Z");
    expect(shouldAutoReply(null, now)).toBe(true);
    expect(shouldAutoReply("2026-12-21T10:00:00Z", now)).toBe(false);
    expect(shouldAutoReply("2026-12-21T01:00:00Z", now)).toBe(true); // 13 h ago, past the 12 h quiet period
  });
  it("only accepts Twilio media addresses", () => {
    expect(isTwilioMedia(`https://api.twilio.com/2010-04-01/Accounts/AC${"a".repeat(32)}/Messages/MM${"b".repeat(32)}/Media/ME${"c".repeat(32)}`)).toBe(true);
    expect(isTwilioMedia("https://evil.example/x")).toBe(false);
  });
  it("keeps WhatsApp's 24-hour window; texts are always open", () => {
    const m = (at: string, channel: "whatsapp" | "sms") => ({ id: at, createdAt: at, direction: "in" as const, channel, phone: "+1", name: null, body: "", media: [], sentByName: null, status: "received" as const, error: null, readAt: null, inReplyTo: null });
    expect(replyWindow([m("2026-12-20T10:00:00Z", "whatsapp")], new Date("2026-12-21T09:59:00Z")).canReply).toBe(true);
    expect(replyWindow([m("2026-12-20T10:00:00Z", "whatsapp")], new Date("2026-12-21T10:01:00Z")).canReply).toBe(false);
    expect(replyWindow([m("2026-12-01T10:00:00Z", "sms")], new Date("2026-12-21T10:01:00Z")).canReply).toBe(true);
    expect(conversations([m("2026-12-20T10:00:00Z", "whatsapp")], new Date("2026-12-20T11:00:00Z"))[0].unread).toBe(1);
  });
});

describe("inbox on the real database", () => {
  it("saves a reply once, matches the person and their last alert, and auto-replies once", async () => {
    const sql = await setup();
    await sql.query(
      `insert into alerts (kind, keys, user_id, name, phone, channel, body, status, created_at) values ('changes', '{changes:MB-3001-RW:x}', $1, 'Chef Marco', '+12849990000', 'whatsapp', 'MarketBVI: RiteWay 2 changes on MB-3001', 'sent', '2026-12-21T12:00:00Z')`,
      [CHEF],
    );
    const at = new Date("2026-12-21T14:00:00Z");
    const f = { From: "whatsapp:+12849990000", Body: "Swap is fine", MessageSid: "SM1", NumMedia: "1", MediaUrl0: "https://api.twilio.com/x", MediaContentType0: "image/jpeg", ProfileName: "Marco" };
    expect(await receive(sql, f, at)).toEqual({ saved: true, autoReply: inboxSettings.autoReply });
    expect(await receive(sql, f, at)).toEqual({ saved: false, autoReply: null }); // Twilio retried: saved once
    expect(await receive(sql, { ...f, MessageSid: "SM2", NumMedia: "0", Body: "Also limes" }, new Date("2026-12-21T14:05:00Z"))).toEqual({ saved: true, autoReply: null });

    const [c] = await listConversations(sql, new Date("2026-12-21T14:10:00Z"));
    expect(c).toMatchObject({ phone: "+12849990000", name: "Chef Marco", unread: 2, channel: "whatsapp", canReply: true });
    expect(await unreadCount(sql)).toBe(2);
    expect(await mediaOf(sql, c.last.id, 0)).toBeNull();

    const open = await openConversation(sql, "+12849990000", new Date("2026-12-21T14:10:00Z"));
    expect(open.messages.map((m) => [m.direction, m.body.slice(0, 12)])).toEqual([["in", "Swap is fine"], ["out", inboxSettings.autoReply.slice(0, 12)], ["in", "Also limes"]]);
    expect(open.messages[0].inReplyTo).toMatchObject({ kind: "changes", orderId: "MB-3001" });
    expect(open.messages[0].media).toEqual([{ url: "https://api.twilio.com/x", type: "image/jpeg" }]);
    expect(await unreadCount(sql)).toBe(0);
  });

  it("an unknown number keeps its WhatsApp name", async () => {
    const sql = await setup();
    await receive(sql, { From: "whatsapp:+12845550000", Body: "Hi", MessageSid: "SM9", ProfileName: "Speedy's" }, new Date("2026-12-21T14:00:00Z"));
    expect((await listConversations(sql, new Date("2026-12-21T14:00:00Z")))[0].name).toBe("Speedy's");
  });

  it("answers the same way they wrote, and refuses WhatsApp after 24 hours", async () => {
    const sql = await setup();
    await receive(sql, { From: "whatsapp:+12849990000", Body: "ok", MessageSid: "SM1" }, new Date("2026-12-21T14:00:00Z"));
    const sent: { to: string; channel: string; body: string }[] = [];
    const sender: Sender = { async send(to, channel, body) { sent.push({ to, channel, body }); return { id: `SM9${sent.length}` }; } };
    const m = await reply(sql, sender, { phone: "+12849990000", text: "  Thanks Marco  ", userId: DESK, name: "Desk Dana" }, new Date("2026-12-21T15:00:00Z"));
    expect(sent).toEqual([{ to: "+12849990000", channel: "whatsapp", body: "Thanks Marco" }]);
    expect(m).toMatchObject({ direction: "out", sentByName: "Desk Dana", status: "sent" });
    await expect(reply(sql, sender, { phone: "+12849990000", text: "Late", userId: DESK, name: "Desk Dana" }, new Date("2026-12-22T14:01:00Z"))).rejects.toThrow("closed");
    await expect(reply(sql, sender, { phone: "+12849990000", text: "   ", userId: DESK, name: "Desk Dana" }, new Date("2026-12-21T15:00:00Z"))).rejects.toThrow("Write an answer");

    const failing: Sender = { async send() { throw new Error("Twilio down"); } };
    await expect(reply(sql, failing, { phone: "+12849990000", text: "Again", userId: DESK, name: "Desk Dana" }, new Date("2026-12-21T15:01:00Z"))).rejects.toThrow("Twilio down");
    const [last] = await sql.query<{ status: string }>("select status from inbox_messages order by id desc limit 1");
    expect(last.status).toBe("failed");

    await receive(sql, { From: "+12848880000", Body: "by text", MessageSid: "SM5" }, new Date("2026-12-01T14:00:00Z"));
    await reply(sql, sender, { phone: "+12848880000", text: "Text back", userId: DESK, name: "Desk Dana" }, new Date("2026-12-21T15:00:00Z"));
    expect(sent.at(-1)).toEqual({ to: "+12848880000", channel: "sms", body: "Text back" });
  });
});
