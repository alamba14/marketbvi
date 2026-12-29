import { afterAll, describe, expect, it, vi } from "vitest";
import { createMarketService } from "@/data/core/service";
import { mockProcessor } from "@/data/mock/cardProcessor";
import { products, properties, vendors } from "@/data/mock/seed";
import { setContact } from "@/data/supabase/people";
import { pgStore } from "@/data/supabase/pgStore";
import { freshDb } from "@/data/supabase/testDb";
import { runAlerts, twilioSender, type Sender } from "./alerts";

const CHEF = "00000000-0000-4000-8000-000000000001";
const RITEWAY = "00000000-0000-4000-8000-000000000002";
const NOPHONE = "00000000-0000-4000-8000-000000000003";

afterAll(() => vi.useRealTimers());

describe("text alerts on the real database", () => {
  it("texts the right people once, logs every text, and only logs when texts aren't set up", async () => {
    const { sql } = await freshDb();
    await sql.query("insert into auth.users (id, email) values ($1, 'c@x.com'), ($2, 'r@x.com'), ($3, 'n@x.com')", [CHEF, RITEWAY, NOPHONE]);
    await sql.query("insert into people (user_id, email, name) values ($1, 'c@x.com', 'Chef Marco'), ($2, 'r@x.com', 'Rita'), ($3, 'n@x.com', 'No Phone')", [CHEF, RITEWAY, NOPHONE]);
    await sql.query(
      "insert into memberships (user_id, role, property_id, vendor_id) values ($1, 'chef', 'saba-rock', null), ($2, 'vendor_admin', null, 'riteway'), ($3, 'vendor_staff', null, 'riteway')",
      [CHEF, RITEWAY, NOPHONE],
    );
    await setContact(sql, { userId: RITEWAY, phone: "340 1234", channel: "sms" });
    await setContact(sql, { userId: CHEF, phone: "+1 284 999 0000", channel: "whatsapp" });

    const catalog = { properties, vendors, products };
    const svc = createMarketService(pgStore(sql), catalog, mockProcessor);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T13:00:00Z")); // Mon 9:00 Tortola
    await svc.placeOrder({ propertyId: "saba-rock", deliveryDate: "2026-12-01", lines: [{ productId: "rw-limes", qty: 2 }], notes: {} }, "Chef Marco");
    const db = await pgStore(sql).load();
    const at = new Date("2026-11-30T13:05:00Z");

    const texts: { to: string; body: string }[] = [];
    const sender: Sender = { async send(to, _c, body) { texts.push({ to, body }); return { id: `SM${texts.length}` }; } };
    const r1 = await runAlerts(sql, catalog, db, at, sender);
    // The vendor's new order, and the kitchen's "placed" receipt (29/12).
    expect(r1).toEqual({ texts: 2, off: 0, failed: 0 });
    const toVendor = texts.filter((x) => x.body.includes("new order"));
    expect(toVendor.map((x) => x.to)).toEqual(["+12843401234"]); // Rita (vendor admin with a phone); staff without a phone gets nothing
    expect(texts.some((x) => x.body.includes("Chef Marco placed"))).toBe(true);

    expect(await runAlerts(sql, catalog, db, at, sender)).toEqual({ texts: 0, off: 0, failed: 0 }); // never twice

    const log = await sql.query<{ status: string; name: string }>("select status, name from alerts");
    expect(log).toContainEqual({ status: "sent", name: "Rita" });
    expect(log.length).toBe(2);
  });

  it("is off until the Twilio keys are there", () => {
    expect(twilioSender({})).toBeNull();
    expect(twilioSender({ TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_FROM: "+15550001111" })).not.toBeNull();
  });

  it("refuses a phone number it can't read", async () => {
    const { sql } = await freshDb({ seed: false });
    await expect(setContact(sql, { userId: CHEF, phone: "12", channel: "sms" })).rejects.toThrow("doesn't look like a phone number");
  });
});
