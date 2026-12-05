"use client";
import { can, type Ability } from "@/domain/roles";
import type { Role, Session } from "@/domain/types";
import { activeSource } from "@/lib/supabase";
import { useSession } from "./stores";

/** The roles that decide what someone sees. Live app: no roles saved = nothing extra (never "everything"). */
export const rolesOf = (s: Session | null | undefined): Role[] | undefined => s?.roles ?? (activeSource() === "supabase" ? [] : undefined);

/** Can the signed-in person do this here? (Live app: from their roles. Demo: always.) */
export function useCan(ability: Ability): boolean {
  const session = useSession((s) => s.session);
  return can(rolesOf(session), ability);
}
