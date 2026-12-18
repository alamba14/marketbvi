// Who is calling: the Supabase user from the session cookie + their memberships from Postgres.
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabaseServer";
import type { Sql } from "@/data/supabase/pgStore";
import type { Ctx, Membership } from "./permissions";

/** Checks the session first (no database needed to refuse a stranger), then loads memberships. */
export async function getCtx(getSql: () => Sql): Promise<Ctx | null> {
  const supabase = supabaseServer(await cookies());
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return null;
  const sql = getSql();
  const rows = await sql.query<{ role: Membership["role"]; property_id: string | null; vendor_id: string | null }>(
    "select role, property_id, vendor_id from memberships where user_id = $1",
    [user.id],
  );
  const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string };
  return {
    userId: user.id,
    name: meta.full_name || meta.name || user.email || "User",
    email: user.email ?? undefined,
    aal: level?.currentLevel === "aal2" ? "aal2" : "aal1",
    memberships: rows.map((r) => ({ role: r.role, propertyId: r.property_id, vendorId: r.vendor_id })),
  };
}
