// QR invites: create (admins), look up (anyone with the link), redeem (the signed-in person gets the role).
import { BUYER_ROLES, grant, VENDOR_ROLES, type Role } from "./people";
import type { Sql } from "./pgStore";

export interface Invite {
  code: string;
  role: Role;
  propertyId: string | null;
  vendorId: string | null;
  label: string | null;
  createdAt: string;
  expiresAt: string;
  maxUses: number;
  uses: number;
  revoked: boolean;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
export function newCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  return [...random(12)].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

type Row = { code: string; role: Role; property_id: string | null; vendor_id: string | null; label: string | null; created_at: string | Date; expires_at: string | Date; max_uses: number; uses: number; revoked: boolean };
const iso = (d: string | Date) => new Date(d).toISOString();
const toInvite = (r: Row): Invite => ({ code: r.code, role: r.role, propertyId: r.property_id, vendorId: r.vendor_id, label: r.label, createdAt: iso(r.created_at), expiresAt: iso(r.expires_at), maxUses: r.max_uses, uses: r.uses, revoked: r.revoked });

export async function createInvite(sql: Sql, i: { role: Role; propertyId?: string | null; vendorId?: string | null; label?: string; days?: number; maxUses?: number; createdBy: string }): Promise<Invite> {
  if (i.role === "admin") throw new Error("Admins are added by hand in People and access, never by invite");
  const propertyId = (BUYER_ROLES as readonly string[]).includes(i.role) ? i.propertyId ?? null : null;
  const vendorId = (VENDOR_ROLES as readonly string[]).includes(i.role) ? i.vendorId ?? null : null;
  if ((BUYER_ROLES as readonly string[]).includes(i.role) && !propertyId) throw new Error("Pick the hotel or restaurant");
  if ((VENDOR_ROLES as readonly string[]).includes(i.role) && !vendorId) throw new Error("Pick the vendor");
  const days = Math.min(Math.max(i.days ?? 7, 1), 30);
  const maxUses = Math.min(Math.max(i.maxUses ?? 1, 1), 50);
  const [r] = await sql.query<Row>(
    `insert into invites (code, role, property_id, vendor_id, label, created_by, expires_at, max_uses)
     values ($1, $2, $3, $4, $5, $6, now() + ($7::int * interval '1 day'), $8) returning *`,
    [newCode(), i.role, propertyId, vendorId, i.label?.trim() || null, i.createdBy, days, maxUses],
  );
  return toInvite(r);
}

export async function listInvites(sql: Sql): Promise<Invite[]> {
  return (await sql.query<Row>("select * from invites order by created_at desc limit 100")).map(toInvite);
}

export async function revokeInvite(sql: Sql, code: string): Promise<void> {
  await sql.query("update invites set revoked = true where code = $1", [code]);
}

/** What the join page shows before sign-in: the role and the place, or why it can't be used. */
export async function inviteInfo(sql: Sql, code: string): Promise<{ ok: true; role: Role; place: string } | { ok: false; why: string }> {
  const [r] = await sql.query<Row & { place: string | null }>(
    `select i.*, coalesce(p.name, v.name) as place from invites i
       left join properties p on p.id = i.property_id left join vendors v on v.id = i.vendor_id
      where i.code = $1`,
    [code.toUpperCase()],
  );
  if (!r) return { ok: false, why: "This invite doesn't exist. Check the code or ask MarketBVI for a new one." };
  if (r.revoked) return { ok: false, why: "This invite was cancelled. Ask MarketBVI for a new one." };
  if (new Date(r.expires_at) < new Date()) return { ok: false, why: "This invite has expired. Ask MarketBVI for a new one." };
  if (r.uses >= r.max_uses) return { ok: false, why: "This invite has already been used. Ask MarketBVI for a new one." };
  return { ok: true, role: r.role, place: r.place ?? (r.role === "driver" ? "the driver's run" : "MarketBVI") };
}

/** The signed-in person uses the invite: one use is taken (atomically) and they get the role. */
export async function redeemInvite(sql: Sql, code: string, userId: string): Promise<{ role: Role; propertyId: string | null; vendorId: string | null }> {
  const info = await inviteInfo(sql, code);
  if (!info.ok) throw new Error(info.why);
  const [r] = await sql.query<Row>(
    `update invites set uses = uses + 1
      where code = $1 and not revoked and expires_at > now() and uses < max_uses returning *`,
    [code.toUpperCase()],
  );
  if (!r) throw new Error("This invite has just been used up. Ask MarketBVI for a new one.");
  await grant(sql, { userId, role: r.role, propertyId: r.property_id, vendorId: r.vendor_id });
  return { role: r.role, propertyId: r.property_id, vendorId: r.vendor_id };
}
