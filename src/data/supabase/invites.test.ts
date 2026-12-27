import { describe, expect, it } from "vitest";
import { createInvite, inviteInfo, listInvites, newCode, redeemInvite, revokeInvite } from "./invites";
import { freshDb } from "./testDb";

const ADMIN = "00000000-0000-4000-8000-0000000000a1";
const MARCO = "00000000-0000-4000-8000-0000000000b1";
const ANA = "00000000-0000-4000-8000-0000000000b2";

async function db() {
  const { sql } = await freshDb();
  await sql.query("insert into auth.users (id, email) values ($1, 'a@x.com'), ($2, 'm@x.com'), ($3, 'n@x.com')", [ADMIN, MARCO, ANA]);
  await sql.query("insert into people (user_id, email, name) values ($1, 'a@x.com', 'Admin'), ($2, 'm@x.com', 'Marco'), ($3, 'n@x.com', 'Ana')", [ADMIN, MARCO, ANA]);
  return sql;
}

describe("QR invites (founder, 4/12)", () => {
  it("codes are 12 easy-to-read characters", () => {
    expect(newCode()).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
  });

  it("a chef invite gives that role at that place, once", async () => {
    const sql = await db();
    const inv = await createInvite(sql, { role: "chef", propertyId: "saba-rock", label: "Chef Marco", createdBy: ADMIN });
    expect(await inviteInfo(sql, inv.code)).toEqual({ ok: true, role: "chef", place: "Saba Rock", name: "Chef Marco" });
    expect(await redeemInvite(sql, inv.code.toLowerCase(), MARCO)).toEqual({ role: "chef", propertyId: "saba-rock", vendorId: null });
    const [m] = await sql.query<{ role: string; property_id: string }>("select role, property_id from memberships where user_id = $1", [MARCO]);
    expect(m).toEqual({ role: "chef", property_id: "saba-rock" });
    await expect(redeemInvite(sql, inv.code, ANA)).rejects.toThrow("already been used");
  });

  it("money and team roles are for one person, 2 days at most; known roles only (round 3)", async () => {
    const sql = await db();
    const acc = await createInvite(sql, { role: "accounts", propertyId: "saba-rock", maxUses: 50, days: 30, createdBy: ADMIN });
    expect(acc.maxUses).toBe(1);
    expect(Date.parse(acc.expiresAt) - Date.now()).toBeLessThanOrEqual(2 * 86_400_000 + 5_000);
    expect((await createInvite(sql, { role: "order_desk", maxUses: 20, createdBy: ADMIN })).maxUses).toBe(1);
    expect((await createInvite(sql, { role: "receiver", propertyId: "saba-rock", maxUses: 5, createdBy: ADMIN })).maxUses).toBe(5);
    // Vendor office (founder 18/12): 1 person, up to 90 days, so a vendor's manager can be set up weeks ahead
    const vo = await createInvite(sql, { role: "vendor_admin", vendorId: "riteway", maxUses: 5, days: 365, createdBy: ADMIN });
    expect(vo.maxUses).toBe(1);
    expect(Date.parse(vo.expiresAt) - Date.now()).toBeGreaterThan(89 * 86_400_000);
    expect(Date.parse(vo.expiresAt) - Date.now()).toBeLessThanOrEqual(90 * 86_400_000 + 5_000);
    await expect(createInvite(sql, { role: "boss" as never, createdBy: ADMIN })).rejects.toThrow("Pick a role");
    // the database refuses them too (migration 0013)
    await expect(sql.query("insert into invites (code, role, expires_at) values ('X1', 'boss', now() + interval '1 day')")).rejects.toThrow();
    await expect(sql.query("insert into invites (code, role, expires_at, max_uses) values ('X2', 'order_desk', now() + interval '1 day', 5)")).rejects.toThrow();
  });

  it("a phone on the invite goes on their profile with WhatsApp alerts when they join (18/12)", async () => {
    const sql = await db();
    await expect(createInvite(sql, { role: "vendor_admin", vendorId: "riteway", phone: "12", createdBy: ADMIN })).rejects.toThrow("phone number");
    const inv = await createInvite(sql, { role: "vendor_admin", vendorId: "riteway", phone: "+1 284 542 9196", label: "Anthony", createdBy: ADMIN });
    expect(inv.phone).toBe("+12845429196");
    await redeemInvite(sql, inv.code, MARCO);
    const [p] = await sql.query<{ phone: string; alert_channel: string }>("select phone, alert_channel from people where user_id = $1", [MARCO]);
    expect(p).toEqual({ phone: "+12845429196", alert_channel: "whatsapp" });
  });

  it("scanning again with the role already held takes no use", async () => {
    const sql = await db();
    const inv = await createInvite(sql, { role: "chef", propertyId: "saba-rock", maxUses: 3, createdBy: ADMIN });
    await redeemInvite(sql, inv.code, MARCO);
    await redeemInvite(sql, inv.code, MARCO);
    await redeemInvite(sql, inv.code, MARCO);
    expect((await listInvites(sql)).find((i) => i.code === inv.code)?.uses).toBe(1);
  });

  it("several uses, cancelling, and never admin", async () => {
    const sql = await db();
    const inv = await createInvite(sql, { role: "vendor_staff", vendorId: "riteway", maxUses: 2, createdBy: ADMIN });
    await redeemInvite(sql, inv.code, MARCO);
    await revokeInvite(sql, inv.code);
    await expect(redeemInvite(sql, inv.code, ANA)).rejects.toThrow("cancelled");
    await expect(createInvite(sql, { role: "admin", createdBy: ADMIN })).rejects.toThrow("never by invite");
    await expect(createInvite(sql, { role: "chef", createdBy: ADMIN })).rejects.toThrow("Pick the hotel");
    expect((await listInvites(sql))[0]).toMatchObject({ role: "vendor_staff", uses: 1, revoked: true });
  });

  it("expired invites can't be used", async () => {
    const sql = await db();
    const inv = await createInvite(sql, { role: "driver", createdBy: ADMIN });
    await sql.query("update invites set expires_at = now() - interval '1 minute' where code = $1", [inv.code]);
    expect(await inviteInfo(sql, inv.code)).toMatchObject({ ok: false });
    await expect(redeemInvite(sql, inv.code, MARCO)).rejects.toThrow("expired");
  });

  it("a personal link (26/12): name and email filled in, one person; the join page knows if that email already has a login", async () => {
    const sql = await db();
    const inv = await createInvite(sql, { role: "vendor_staff", vendorId: "riteway", label: "Tony", email: " Tony@SeaWorldPR.com ", maxUses: 5, createdBy: ADMIN });
    expect([inv.email, inv.maxUses]).toEqual(["tony@seaworldpr.com", 1]);
    expect(await inviteInfo(sql, inv.code)).toEqual({ ok: true, role: "vendor_staff", place: "RiteWay", name: "Tony", email: "tony@seaworldpr.com", hasLogin: false });
    const again = await createInvite(sql, { role: "chef", propertyId: "saba-rock", label: "Marco", email: "m@x.com", createdBy: ADMIN });
    expect(await inviteInfo(sql, again.code)).toMatchObject({ name: "Marco", email: "m@x.com", hasLogin: true });
    await expect(createInvite(sql, { role: "chef", propertyId: "saba-rock", email: "not-an-email", createdBy: ADMIN })).rejects.toThrow("Check the email");
  });

  it("works where the server can't read the auth schema, as on the live database (27/12)", async () => {
    const sql = await db();
    const inv = await createInvite(sql, { role: "vendor_admin", vendorId: "riteway", label: "Chris", email: "chris@x.com", createdBy: ADMIN });
    await sql.query("create role no_auth_reader bypassrls");
    await sql.query("grant execute on all functions in schema public to no_auth_reader");
    await sql.query("grant usage on schema public to no_auth_reader");
    await sql.query("grant select on all tables in schema public to no_auth_reader");
    await sql.query("revoke all on schema auth from no_auth_reader");
    await sql.query("set role no_auth_reader");
    try {
      expect(await inviteInfo(sql, inv.code)).toMatchObject({ ok: true, name: "Chris", email: "chris@x.com", hasLogin: false });
    } finally {
      await sql.query("reset role");
    }
  });
});
