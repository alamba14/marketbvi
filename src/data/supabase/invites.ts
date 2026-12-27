// QR invites: create (admins), look up (anyone with the link), redeem (the signed-in person gets the role).
import { normalizePhone } from "@/domain/alerts";
import { BUYER_ROLES, grant, VENDOR_ROLES, type Role } from "./people";
import type { Sql } from "./pgStore";
import { ONE_PERSON_ROLES } from "@/domain/roles";

export interface Invite {
  code: string;
  role: Role;
  propertyId: string | null;
  vendorId: string | null;
  label: string | null;
  /** Phone for alerts, put on their profile with WhatsApp on when they join (18/12). */
  phone: string | null;
  /** Their email, filled in by MarketBVI (26/12): the join page arrives with it, so they only choose a password. */
  email: string | null;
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

type Row = { code: string; role: Role; property_id: string | null; vendor_id: string | null; label: string | null; phone?: string | null; email?: string | null; created_at: string | Date; expires_at: string | Date; max_uses: number; uses: number; revoked: boolean };
const iso = (d: string | Date) => new Date(d).toISOString();
const toInvite = (r: Row): Invite => ({ code: r.code, role: r.role, propertyId: r.property_id, vendorId: r.vendor_id, label: r.label, phone: r.phone ?? null, email: r.email ?? null, createdAt: iso(r.created_at), expiresAt: iso(r.expires_at), maxUses: r.max_uses, uses: r.uses, revoked: r.revoked });

const INVITABLE: readonly Role[] = [...BUYER_ROLES, ...VENDOR_ROLES, "driver", "order_desk", "account_manager"];
/** Longest an unused invite can wait. Vendor office (founder 18/12): a vendor's manager may be set up weeks ahead,
 * so up to 90 days, still for 1 person. Other money and team roles: 2 days. Once used, access never expires. */
export const VENDOR_OFFICE_INVITE_MAX_DAYS = 90;
export const inviteLimits = (role: Role, days?: number, maxUses?: number) =>
  role === "vendor_admin"
    ? { days: Math.min(Math.max(days ?? VENDOR_OFFICE_INVITE_MAX_DAYS, 1), VENDOR_OFFICE_INVITE_MAX_DAYS), maxUses: 1 }
    : ONE_PERSON_ROLES.includes(role)
      ? { days: Math.min(Math.max(days ?? 2, 1), 2), maxUses: 1 }
      : { days: Math.min(Math.max(days ?? 7, 1), 30), maxUses: Math.min(Math.max(maxUses ?? 1, 1), 50) };

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function createInvite(sql: Sql, i: { role: Role; propertyId?: string | null; vendorId?: string | null; label?: string; phone?: string; email?: string; days?: number; maxUses?: number; createdBy: string }): Promise<Invite> {
  const phone = i.phone?.trim() ? normalizePhone(i.phone) : null;
  if (i.phone?.trim() && !phone) throw new Error("That doesn't look like a phone number. Try +1 284 542 9196");
  const email = i.email?.trim().toLowerCase() || null;
  if (email && !EMAIL_RE.test(email)) throw new Error("Check the email address");
  if (i.role === "admin") throw new Error("Admins are added by hand in People and access, never by invite");
  if (!INVITABLE.includes(i.role)) throw new Error("Pick a role from the list");
  const propertyId = (BUYER_ROLES as readonly string[]).includes(i.role) ? i.propertyId ?? null : null;
  const vendorId = (VENDOR_ROLES as readonly string[]).includes(i.role) ? i.vendorId ?? null : null;
  if ((BUYER_ROLES as readonly string[]).includes(i.role) && !propertyId) throw new Error("Pick the hotel or restaurant");
  if ((VENDOR_ROLES as readonly string[]).includes(i.role) && !vendorId) throw new Error("Pick the vendor");
  // With an email it's one person's link.
  const { days, maxUses } = inviteLimits(i.role, i.days, email ? 1 : i.maxUses);
  const [r] = await sql.query<Row>(
    `insert into invites (code, role, property_id, vendor_id, label, created_by, expires_at, max_uses, phone, email)
     values ($1, $2, $3, $4, $5, $6, now() + ($7::int * interval '1 day'), $8, $9, $10) returning *`,
    [newCode(), i.role, propertyId, vendorId, i.label?.trim() || null, i.createdBy, days, maxUses, phone, email],
  );
  return toInvite(r);
}

export async function listInvites(sql: Sql): Promise<Invite[]> {
  return (await sql.query<Row>("select * from invites order by created_at desc limit 100")).map(toInvite);
}

export async function revokeInvite(sql: Sql, code: string): Promise<void> {
  await sql.query("update invites set revoked = true where code = $1", [code]);
}

export type InviteInfo =
  | {
      ok: true;
      role: Role;
      place: string;
      /** Filled in by MarketBVI: the join page greets them and fills in the form. */
      name?: string;
      email?: string;
      /** That email already has a MarketBVI login: they sign in with it instead of creating one. */
      hasLogin?: boolean;
    }
  | { ok: false; why: string };

/** What the join page shows before sign-in: the role and the place (and who it's for), or why it can't be used. */
export async function inviteInfo(sql: Sql, code: string): Promise<InviteInfo> {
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
  const place = r.place ?? (r.role === "driver" ? "the driver's run" : "MarketBVI");
  // From people (everyone who has signed in), not auth.users: the live server may not read the auth schema
  // (27/12: that broke every invite with an email). A failed check never stops the invite: they create a login.
  const hasLogin = r.email
    ? await sql.query("select 1 from people where lower(email) = $1", [r.email]).then((x) => x.length > 0, () => false)
    : false;
  return {
    ok: true,
    role: r.role,
    place,
    ...(r.label ? { name: r.label } : {}),
    ...(r.email ? { email: r.email, hasLogin } : {}),
  };
}

/** The signed-in person uses the invite: one use is taken (atomically) and they get the role. */
export async function redeemInvite(sql: Sql, code: string, userId: string): Promise<{ role: Role; propertyId: string | null; vendorId: string | null }> {
  const info = await inviteInfo(sql, code);
  if (!info.ok) throw new Error(info.why);
  // Already has this role (scanned twice, or an admin trying their own QR): nothing to add, no use taken.
  const [inv] = await sql.query<Row>("select * from invites where code = $1", [code.toUpperCase()]);
  const [has] = await sql.query(
    `select 1 from memberships where user_id = $1 and role = $2
        and property_id is not distinct from $3 and vendor_id is not distinct from $4`,
    [userId, inv.role, inv.property_id, inv.vendor_id],
  );
  // The phone typed on the invite goes on their profile, with WhatsApp alerts on (founder 18/12).
  const withPhone = async (p: string | null | undefined) => {
    if (p) await sql.query("update people set phone = $2, alert_channel = 'whatsapp' where user_id = $1", [userId, p]);
  };
  if (has) {
    await withPhone(inv.phone);
    return { role: inv.role, propertyId: inv.property_id, vendorId: inv.vendor_id };
  }
  const [r] = await sql.query<Row>(
    `update invites set uses = uses + 1
      where code = $1 and not revoked and expires_at > now() and uses < max_uses returning *`,
    [code.toUpperCase()],
  );
  if (!r) throw new Error("This invite has just been used up. Ask MarketBVI for a new one.");
  await grant(sql, { userId, role: r.role, propertyId: r.property_id, vendorId: r.vendor_id });
  await withPhone(r.phone);
  return { role: r.role, propertyId: r.property_id, vendorId: r.vendor_id };
}

/** No Google account: the invite creates an email + password login (migration 0027 checks the invite again). */
export async function createInvitedLogin(sql: Sql, a: { code: string; email: string; password: string; name: string }): Promise<string> {
  const [r] = await sql.query<{ id: string }>(
    "select marketbvi_private.create_invited_login($1, $2, $3, $4) as id",
    [a.code.toUpperCase(), a.email, a.password, a.name],
  );
  return r.id;
}
