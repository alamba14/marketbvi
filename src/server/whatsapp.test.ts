import { afterEach, describe, expect, it, vi } from "vitest";
import { freshDb } from "@/data/supabase/testDb";
import { setContact } from "@/data/supabase/people";
import { sendTest, twilioSender, type Sender } from "./alerts";
import { approvedTemplates, listTemplates, refreshTemplates, setUpTemplates } from "./whatsapp";
import { WA_TEMPLATES } from "@/domain/whatsapp";

const ME = "00000000-0000-4000-8000-0000000000aa";
const env = { TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_FROM: "+15550001111", TWILIO_WHATSAPP_FROM: "+14155238886" };
afterEach(() => vi.unstubAllGlobals());

async function me(channel: "sms" | "whatsapp") {
  const { sql } = await freshDb({ seed: false });
  await sql.query("insert into auth.users (id, email) values ($1, 'a@x.com')", [ME]);
  await sql.query("insert into people (user_id, email, name) values ($1, 'a@x.com', 'Ana')", [ME]);
  await setContact(sql, { userId: ME, phone: "+1 284 999 0001", channel });
  return sql;
}

describe("WhatsApp alerts (9/12)", () => {
  it("sends WhatsApp as a plain message until a template is approved, then with the template", async () => {
    const sql = await me("whatsapp");
    const calls: { channel: string; template?: unknown }[] = [];
    const sender: Sender = { async send(_to, channel, _b, template) { calls.push({ channel, template }); return { id: "SM1" }; } };
    expect(await sendTest(sql, ME, sender)).toMatch(/by WhatsApp/);
    expect(calls[0]).toEqual({ channel: "whatsapp", template: undefined });
    await sql.query("insert into whatsapp_templates (kind, content_sid, status) values ('test', 'HX123', 'approved')");
    await sendTest(sql, ME, sender);
    expect(calls[1]).toEqual({ channel: "whatsapp", template: { contentSid: "HX123", variables: { "1": "hi Ana, this is a test message. Your order alerts will arrive here.", "2": "https://marketbvi.vercel.app" } } });
  });

  it("falls back to a text when WhatsApp refuses, and logs it", async () => {
    const sql = await me("whatsapp");
    const sender: Sender = {
      async send(_to, channel) {
        if (channel === "whatsapp") throw new Error("63016 outside the allowed window");
        return { id: "SM2" };
      },
    };
    expect(await sendTest(sql, ME, sender)).toMatch(/by text: WhatsApp didn't go/);
    const [row] = await sql.query<{ channel: string; status: string; error: string }>("select channel, status, error from alerts");
    expect(row).toMatchObject({ channel: "sms", status: "sent" });
    expect(row.error).toMatch(/63016/);
  });

  it("puts the template id and values in the Twilio call instead of the text", async () => {
    const forms: URLSearchParams[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      forms.push(init.body as URLSearchParams);
      return new Response(JSON.stringify({ sid: "SM9" }));
    });
    await twilioSender(env)!.send("+12849990001", "whatsapp", "hello", { contentSid: "HX1", variables: { "1": "a", "2": "b" } });
    await twilioSender(env)!.send("+12849990001", "sms", "hello");
    expect(Object.fromEntries(forms[0])).toEqual({ To: "whatsapp:+12849990001", ContentSid: "HX1", ContentVariables: '{"1":"a","2":"b"}', From: "whatsapp:+14155238886" });
    expect(Object.fromEntries(forms[1])).toEqual({ To: "+12849990001", Body: "hello", From: "+15550001111" });
    await twilioSender({ ...env, TWILIO_FROM: "+1 (629) 567-3819" })!.send("+12849990001", "sms", "hi");
    expect(forms[2].get("From")).toBe("+16295673819"); // typed with spaces and brackets
  });

  it("creates the templates, sends them for approval and reads back Meta's answer", async () => {
    const { sql } = await freshDb({ seed: false });
    let n = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.endsWith("/v1/Content")) return new Response(JSON.stringify({ sid: `HX${++n}`, body: JSON.parse(String(init!.body)) }));
      if (url.endsWith("/ApprovalRequests/whatsapp")) return new Response(JSON.stringify({ status: "received" }));
      if (url.endsWith("/ApprovalRequests"))
        return new Response(JSON.stringify({ whatsapp: url.includes("/HX1/") ? { status: "approved" } : url.includes("/HX2/") ? { status: "rejected", rejection_reason: "Too generic" } : url.includes("/HX3/") ? { status: "unsubmitted", name: "mbvi_changes" } : { status: "received" } }));
      return new Response("{}", { status: 404 });
    });
    expect(await setUpTemplates(sql, env)).toEqual({ created: Object.keys(WA_TEMPLATES).length, errors: [] });
    expect(await setUpTemplates(sql, env)).toEqual({ created: 0, errors: [] }); // nothing twice
    await refreshTemplates(sql, env);
    const list = await listTemplates(sql);
    expect(list.find((t) => t.kind === "new_order")).toMatchObject({ status: "approved" });
    expect(list.find((t) => t.kind === "confirm_reminder")).toMatchObject({ status: "rejected", reason: "Too generic" });
    expect([...(await approvedTemplates(sql)).keys()]).toEqual(["new_order"]);
    expect(list.find((t) => t.kind === "changes")).toMatchObject({ status: "pending", reason: "Meta status: submitted" }); // was never submitted: sent now
    expect(list.find((t) => t.kind === "on_the_way")).toMatchObject({ status: "pending", reason: "Meta status: received" });
    expect((await setUpTemplates(sql, env)).created).toBe(1); // a rejected one is made again, under a new name
    await expect(setUpTemplates(sql, {})).rejects.toThrow(/Twilio keys/);
  });
});
