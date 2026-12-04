// People and their access (server only). Everyone who signs in is recorded in `people`;
// what they may do lives in `memberships`. Only MarketBVI admins call grant/revoke
// (checked in src/app/api/people before these run).
import type { Membership } from "@/server/permissions";
import { normalizePhone } from "@/domain/alerts";
import type { Sql } from "./pgStore";

export interface Person {
  userId: string;
  email: string;
  name: string;
  firstSeen: string;
  lastSeen: string;
  /** For text alerts (+1284…), and how: sms, whatsapp or off. */
  phone: string | null;
  alertChannel: "sms" | "whatsapp" | "off";
  memberships: (Membership & { id: string })[];
}

export const BUYER_ROLES = ["chef", "bartender", "purchasing", "accounts", "owner", "receiver"] as const;
export const VENDOR_ROLES = ["vendor_admin", "vendor_staff"] as const;
export const TEAM_ROLES = ["order_desk", "account_manager", "driver", "admin"] as const;
export type Role = Membership["role"];

export async function recordSignIn(sql: Sql, p: { userId: string; email: string; name: string }): Promise<void> {
  await sql.query(
    `insert into people (user_id, email, name) values ($1, $2, $3)
     on conflict (user_id) do update set email = excluded.email, name = excluded.name, last_seen = now()`,
    [p.userId, p.email, p.name],
  );
}

export async function listPeople(sql: Sql): Promise<Person[]> {
  const people = await sql.query<{ user_id: string; email: string; name: string; first_seen: string | Date; last_seen: string | Date; phone: string | null; alert_channel: Person["alertChannel"] }>(
    "select user_id, email, name, first_seen, last_seen, phone, alert_channel from people order by last_seen desc",
  );
  const ms = await sql.query<{ id: string; user_id: string; role: Role; property_id: string | null; vendor_id: string | null }>(
    "select id, user_id, role, property_id, vendor_id from memberships order by created_at",
  );
  const iso = (d: string | Date) => (d instanceof Date ? d.toISOString() : new Date(d).toISOString());
  return people.map((p) => ({
    userId: p.user_id,
    email: p.email,
    name: p.name,
    firstSeen: iso(p.first_seen),
    lastSeen: iso(p.last_seen),
    phone: p.phone,
    alertChannel: p.alert_channel,
    memberships: ms.filter((m) => m.user_id === p.user_id).map((m) => ({ id: m.id, role: m.role, propertyId: m.property_id, vendorId: m.vendor_id })),
  }));
}

/** Give someone a role. Buyer roles need a property, vendor roles a vendor, team roles neither. */
export async function grant(sql: Sql, g: { userId: string; role: Role; propertyId?: string | null; vendorId?: string | null }): Promise<void> {
  const propertyId = (BUYER_ROLES as readonly string[]).includes(g.role) ? g.propertyId ?? null : null;
  const vendorId = (VENDOR_ROLES as readonly string[]).includes(g.role) ? g.vendorId ?? null : null;
  if ((BUYER_ROLES as readonly string[]).includes(g.role) && !propertyId) throw new Error("Pick the hotel or restaurant");
  if ((VENDOR_ROLES as readonly string[]).includes(g.role) && !vendorId) throw new Error("Pick the vendor");
  const known = await sql.query<{ n: number }>("select count(*)::int as n from people where user_id = $1", [g.userId]);
  if (!known[0]?.n) throw new Error("That person hasn't signed in yet");
  await sql.query(
    `insert into memberships (user_id, role, property_id, vendor_id) values ($1, $2, $3, $4)
     on conflict do nothing`,
    [g.userId, g.role, propertyId, vendorId],
  );
}

/** Take a role away. The last admin can't be removed, so nobody gets locked out. */
export async function revoke(sql: Sql, membershipId: string): Promise<void> {
  const rows = await sql.query<{ role: Role }>("select role from memberships where id = $1", [membershipId]);
  if (!rows.length) return;
  if (rows[0].role === "admin") {
    const admins = await sql.query<{ n: number }>("select count(*)::int as n from memberships where role = 'admin'");
    if (admins[0].n <= 1) throw new Error("This is the last admin. Make someone else admin first.");
  }
  await sql.query("delete from memberships where id = $1", [membershipId]);
}

/** Phone and how to text someone. An empty phone turns texts off for them. */
export async function setContact(sql: Sql, c: { userId: string; phone: string; channel: Person["alertChannel"] }): Promise<void> {
  const phone = c.phone.trim() ? normalizePhone(c.phone) : null;
  if (c.phone.trim() && !phone) throw new Error("That doesn't look like a phone number. Try 340 1234 or +1 284 340 1234");
  if (!["sms", "whatsapp", "off"].includes(c.channel)) throw new Error("Pick text, WhatsApp or off");
  const done = await sql.query("update people set phone = $2, alert_channel = $3 where user_id = $1 returning user_id", [c.userId, phone, c.channel]);
  if (!done.length) throw new Error("That person hasn't signed in yet");
}

/** Remove someone's two-step code (lost or new phone): next time the app walks them through setup again. */
export async function resetTwoStep(sql: Sql, userId: string): Promise<number> {
  const [r] = await sql.query<{ n: number }>("select public.reset_two_step($1::uuid) as n", [userId]);
  return Number(r?.n ?? 0);
}

/** The property's boat / receiving phone, for the driver. Empty clears it. */
export async function setPropertyPhone(sql: Sql, propertyId: string, phone: string): Promise<void> {
  const p = phone.trim() ? normalizePhone(phone) : null;
  if (phone.trim() && !p) throw new Error("That doesn't look like a phone number. Try 340 1234 or +1 284 340 1234");
  const done = await sql.query("update properties set phone = $2 where id = $1 returning id", [propertyId, p]);
  if (!done.length) throw new Error("Property not found");
}
