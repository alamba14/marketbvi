// What each role may do — one list for the server's permission table (src/server/permissions.ts)
// and for the screens (which tabs and buttons a person sees), so they can't drift apart.
import type { Role } from "./types";

export const TEAM_ROLES: Role[] = ["order_desk", "account_manager", "admin"];
/** Order, answer vendor changes. */
export const BUYER_ORDER: Role[] = ["chef", "bartender", "purchasing", "owner"];
/** Any role at a hotel or restaurant: see orders, check in. */
export const BUYER_ANY: Role[] = ["chef", "bartender", "purchasing", "accounts", "owner", "receiver"];
/** Card, statements, approve pay day. */
export const BUYER_MONEY: Role[] = ["accounts", "purchasing", "owner"];
export const VENDOR_ANY: Role[] = ["vendor_admin", "vendor_staff"];
/** The vendor's office: credits, payments, prices. Packing staff can't. */
export const VENDOR_OFFICE: Role[] = ["vendor_admin"];

/** Roles that see money or every kitchen: an invite for one is for one person (1 use) and lasts at most 2 days,
 *  so a forwarded photo of the QR can't hand them to anyone else. (Also checked in Postgres, migration 0013.) */
export const ONE_PERSON_ROLES: Role[] = ["order_desk", "account_manager", "accounts", "purchasing", "owner", "vendor_admin"];

export type Ability = "order" | "checkIn" | "money" | "vendorOffice" | "admin";
const NEEDS: Record<Ability, Role[]> = {
  order: BUYER_ORDER,
  checkIn: BUYER_ANY,
  money: BUYER_MONEY,
  vendorOffice: VENDOR_OFFICE,
  admin: ["admin"],
};

/**
 * Can someone holding these roles (at the place they signed in for) do this?
 * No roles listed = the demo, where one demo person plays every role of a place.
 */
export function can(roles: readonly Role[] | undefined, ability: Ability): boolean {
  if (!roles) return true;
  return roles.some((r) => NEEDS[ability].includes(r));
}

export const ROLE_LABEL: Record<Role, string> = {
  chef: "Chef", bartender: "Bartender", purchasing: "Purchasing", accounts: "Accounts", owner: "Owner / GM", receiver: "Receiving",
  vendor_admin: "Vendor office", vendor_staff: "Packing", order_desk: "Order desk", account_manager: "Account manager", admin: "Admin", driver: "Driver",
};
