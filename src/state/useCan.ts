"use client";
import { can, type Ability } from "@/domain/roles";
import { useSession } from "./stores";

/** Can the signed-in person do this here? (Live app: from their roles. Demo: always.) */
export function useCan(ability: Ability): boolean {
  const roles = useSession((s) => s.session?.roles);
  return can(roles, ability);
}
