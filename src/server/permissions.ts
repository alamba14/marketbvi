// Who may call which MarketRepo method, for which property or vendor.
// Checked on the server for every request (rule 6: each customer sees only its own data).
// RLS in Postgres is the second line of defence for reads.
import type { MarketRepo } from "@/data/repo";

import type { Role } from "@/domain/types";
import { securitySettings } from "@/domain/settings";
import { BUYER_ANY, BUYER_MONEY, BUYER_ORDER, TEAM_ROLES as TEAM, VENDOR_ANY, VENDOR_OFFICE } from "@/domain/roles";
export type { Role };

export interface Membership {
  role: Role;
  propertyId: string | null;
  vendorId: string | null;
}

export interface Ctx {
  userId: string;
  name: string;
  email?: string;
  memberships: Membership[];
  /** "aal2" once the person typed a two-step code in this session (Supabase MFA). */
  aal?: "aal1" | "aal2";
}


export const isTeam = (c: Ctx) => c.memberships.some((m) => TEAM.includes(m.role));
export const isDriver = (c: Ctx) => c.memberships.some((m) => m.role === "driver");
const atProperty = (c: Ctx, pid: unknown, roles: Role[]) => typeof pid === "string" && c.memberships.some((m) => m.propertyId === pid && roles.includes(m.role));
const atVendor = (c: Ctx, vid: unknown, roles: Role[] = VENDOR_ANY) => typeof vid === "string" && c.memberships.some((m) => m.vendorId === vid && roles.includes(m.role));

export type Method = Exclude<keyof MarketRepo, "subscribe" | "resetDemo">;
type Rule = (c: Ctx, args: unknown[]) => boolean;

const anyone: Rule = () => true;
const team: Rule = (c) => isTeam(c);
const buyerOr = (roles: Role[], at = 0): Rule => (c, a) => isTeam(c) || atProperty(c, a[at], roles);
const vendorOr = (at = 0): Rule => (c, a) => isTeam(c) || atVendor(c, a[at]);

/**
 * The permission table. `true` = allowed. Anything not listed is refused.
 * Money approvals belong to the buyer only: MarketBVI never approves a property's payment to its vendors.
 */
export const rules: Record<Method, Rule> = {
  listProperties: anyone,
  getProperty: anyone,
  listVendors: anyone,
  listProducts: anyone,

  placeOrder: (c, a) => isTeam(c) || atProperty(c, (a[0] as { propertyId?: string })?.propertyId, BUYER_ORDER),
  listOrders: buyerOr(BUYER_ANY),
  getOrder: buyerOr(BUYER_ANY),
  listOrdersFull: buyerOr(BUYER_ANY),
  answerChange: buyerOr(BUYER_ORDER),
  checkIn: buyerOr(BUYER_ANY),

  listVendorOrders: vendorOr(),
  getVendorOrder: vendorOr(),
  confirmVendorOrder: vendorOr(),
  answerCredit: (c, a) => isTeam(c) || atVendor(c, a[0], VENDOR_OFFICE),
  listPaymentRunsForVendor: (c, a) => isTeam(c) || atVendor(c, a[0], VENDOR_OFFICE),
  markReceived: (c, a) => atVendor(c, a[0], VENDOR_OFFICE),

  // Vendors record only their own drops (scope.vendorId, enforced again in the service); drivers and the team the rest.
  recordCheckpoints: (c, a) => {
    const scope = (a[2] ?? {}) as { vendorId?: string };
    if (scope.vendorId) return atVendor(c, scope.vendorId) || isTeam(c);
    if (isTeam(c)) return true;
    // Drivers record only their own steps: collected at Spanish Town, handed over at Gun Creek.
    const entries = Array.isArray(a[0]) ? (a[0] as { stage?: string }[]) : [];
    return isDriver(c) && entries.length > 0 && entries.every((e) => e.stage === "collected" || e.stage === "handed_over");
  },
  reportNoBoat: (c) => isTeam(c) || isDriver(c),

  getCard: buyerOr(BUYER_MONEY),
  setCard: buyerOr(BUYER_MONEY),
  listCardCharges: (c, a) => (a[0] === undefined ? isTeam(c) : isTeam(c) || atProperty(c, a[0], BUYER_MONEY)),
  markChargesPaid: team,
  retryCharge: team, // buyers retry through the property-scoped route below (checks the charge's property)
  listPaymentRuns: (c, a) => (a[0] === undefined ? isTeam(c) : isTeam(c) || atProperty(c, a[0], BUYER_MONEY)),
  approvePaymentRun: (c, a) => atProperty(c, a[0], BUYER_MONEY),
  markRunSent: (c, a) => atProperty(c, a[0], BUYER_MONEY),

  applyNineThirtyRule: team,
  runAdjustments: team,
  runDueJobs: team,
  decideCredit: team,
  listProblems: team,
  sortProblem: team,
  logOrderEvent: team,
  listAllOrders: (c) => isTeam(c) || isDriver(c),
  listAllVendorOrders: (c) => isTeam(c) || isDriver(c),
  remindBuyer: team,
  remindVendor: team,
  moveShipment: team,
  // A vendor moves only its own boxes, to a later sailing the same day (30/12).
  chooseLaterSailing: (c, a) => isTeam(c) || atVendor(c, a[0]),
};

/**
 * Actions that move money or give access need a two-step code in this session, on top of the rule above:
 * approving a pay run, telling the app it went to the bank, changing the card on file.
 * (Admin screens — People and access, Catalog import — check the same in their own routes.)
 */
export const twoStep: ReadonlySet<Method> = new Set<Method>(["approvePaymentRun", "markRunSent", "setCard"]);
/** Passes when two-step codes are switched off (securitySettings), or the person typed their code this session. */
export const hasTwoStep = (c: Ctx, s: { twoStepRequired: boolean } = securitySettings) => !s.twoStepRequired || c.aal === "aal2";

export function allowed(c: Ctx, method: string, args: unknown[]): boolean {
  const rule = (rules as Record<string, Rule | undefined>)[method];
  return !!rule && rule(c, args);
}

/** Which argument holds the Actor for each write, so the server can set "who" itself (never trust the browser). */
export const actorArg: Partial<Record<Method, number>> = {
  confirmVendorOrder: 3,
  answerChange: 3,
  applyNineThirtyRule: 1,
  recordCheckpoints: 1,
  reportNoBoat: 2,
  checkIn: 3,
  answerCredit: 4,
  sortProblem: 2,
  logOrderEvent: 2,
  setCard: 2,
  retryCharge: 1,
  markChargesPaid: 2,
  runAdjustments: 0,
  decideCredit: 3,
  approvePaymentRun: 2,
  markRunSent: 2,
  markReceived: 2,
  remindBuyer: 1,
  remindVendor: 1,
  moveShipment: 2,
  chooseLaterSailing: 3,
};

/** The display name in the order thread: the signed-in user, prefixed for MarketBVI staff. */
export function actorFor(c: Ctx, requested?: { who?: string; onBehalfOf?: string }) {
  const who = isTeam(c) ? `MarketBVI · ${c.name}` : c.name;
  return requested?.onBehalfOf && isTeam(c) ? { who, onBehalfOf: requested.onBehalfOf } : { who };
}
