import { describe, expect, it } from "vitest";
import { grant, listPeople, recordSignIn, resetTwoStep, revoke, setPropertyPhone } from "./people";
import { freshDb } from "./testDb";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";

async function setup() {
  const { sql } = await freshDb();
  await sql.query("insert into auth.users (id, email) values ($1, 'founder@example.com'), ($2, 'chef@example.com')", [A, B]);
  await sql.query("insert into memberships (user_id, role) values ($1, 'admin')", [A]);
  return sql;
}

describe("people and access", () => {
  it("records each sign-in once and keeps the latest name", async () => {
    const sql = await setup();
    await recordSignIn(sql, { userId: B, email: "chef@example.com", name: "Chef" });
    await recordSignIn(sql, { userId: B, email: "chef@example.com", name: "Chef Marco" });
    const people = await listPeople(sql);
    expect(people).toHaveLength(1);
    expect(people[0].name).toBe("Chef Marco");
    expect(people[0].memberships).toEqual([]);
  });

  it("gives a chef access to one restaurant, and checks the right target", async () => {
    const sql = await setup();
    await recordSignIn(sql, { userId: B, email: "chef@example.com", name: "Chef" });
    await expect(grant(sql, { userId: B, role: "chef" })).rejects.toThrow(/hotel or restaurant/);
    await expect(grant(sql, { userId: B, role: "vendor_admin" })).rejects.toThrow(/vendor/);
    await grant(sql, { userId: B, role: "chef", propertyId: "ikigai", vendorId: "riteway" });
    await grant(sql, { userId: B, role: "chef", propertyId: "ikigai" }); // twice = once
    const [p] = await listPeople(sql);
    expect(p.memberships).toHaveLength(1);
    expect(p.memberships[0]).toMatchObject({ role: "chef", propertyId: "ikigai", vendorId: null });
  });

  it("refuses people who never signed in", async () => {
    const sql = await setup();
    await expect(grant(sql, { userId: B, role: "driver" })).rejects.toThrow(/hasn't signed in/);
  });

  it("never removes the last admin", async () => {
    const sql = await setup();
    await recordSignIn(sql, { userId: A, email: "founder@example.com", name: "Founder" });
    await recordSignIn(sql, { userId: B, email: "chef@example.com", name: "Chef" });
    const founder = (await listPeople(sql)).find((p) => p.userId === A)!;
    await expect(revoke(sql, founder.memberships[0].id)).rejects.toThrow(/last admin/);
    await grant(sql, { userId: B, role: "admin" });
    await revoke(sql, founder.memberships[0].id);
    expect((await listPeople(sql)).find((p) => p.userId === A)!.memberships).toEqual([]);
  });
});

describe("admin actions", () => {
  it("resets a two-step code and stores a property's boat phone", async () => {
    const { sql } = await freshDb();
    const uid = "00000000-0000-4000-8000-0000000000aa";
    await sql.query("insert into auth.mfa_factors (user_id, factor_type, status) values ($1, 'totp', 'verified')", [uid]);
    expect(await resetTwoStep(sql, uid)).toBe(1);
    expect(await resetTwoStep(sql, uid)).toBe(0);
    await setPropertyPhone(sql, "saba-rock", "340 1234");
    const [p] = await sql.query<{ phone: string }>("select phone from properties where id = 'saba-rock'");
    expect(p.phone).toBe("+12843401234");
    await expect(setPropertyPhone(sql, "saba-rock", "12")).rejects.toThrow("phone number");
  });
});
