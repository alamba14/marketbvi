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
    expect(await inviteInfo(sql, inv.code)).toEqual({ ok: true, role: "chef", place: "Saba Rock" });
    expect(await redeemInvite(sql, inv.code.toLowerCase(), MARCO)).toEqual({ role: "chef", propertyId: "saba-rock", vendorId: null });
    const [m] = await sql.query<{ role: string; property_id: string }>("select role, property_id from memberships where user_id = $1", [MARCO]);
    expect(m).toEqual({ role: "chef", property_id: "saba-rock" });
    await expect(redeemInvite(sql, inv.code, ANA)).rejects.toThrow("already been used");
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
});
