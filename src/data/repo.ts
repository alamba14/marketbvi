import type { vendorLaterSailings } from "../domain/settings";
// The ONLY data interface the UI uses. Today it's backed by dummy data in the
// browser (src/data/mock). When flows 1–5 work, add src/data/supabase and
// swap the implementation in getRepo() — the UI doesn't change.
import type { Move } from "@/domain/reroute";
import type { ConfirmInput } from "@/domain/confirm";
import type { CheckInInput } from "@/domain/delivery";
import type { CardCharge, CardOnFile, Cart, Order, PaymentRun, Problem, Product, Property, Stage, Vendor, VendorOrder } from "@/domain/types";
import { activeSource } from "@/lib/supabase";
import { httpRepo } from "./http/httpRepo";
import { mockRepo } from "./mock/mockRepo";

export interface PlaceOrderResult {
  order: Order;
  vendorOrders: VendorOrder[];
}

export type AnswerTarget =
  | { lineId: string; choice: "fine" | "accept" | "decline" | "dont_send" }
  | { lineId: string; choice: "find_elsewhere"; productId: string; qty: number }
  | { day: true; choice: "accept" | "remove" };

/** One box count at one hand-over. */
export interface CheckpointEntry {
  vendorOrderId: string;
  stage: Exclude<Stage, "packed" | "checked_in">;
  count: number;
  /** At the drop of an order counted when packing: how many of the boxes are heavy (29/12). */
  heavy?: number;
  receiver?: string;
  photo?: string;
  tempF?: number;
  /** A drop on a sailing that has already left: the vendor confirms the boxes did go on it and is recording late
   *  (otherwise it must choose the later sailing first; trial rehearsal 02/01). */
  lateRecord?: boolean;
}

/** Who is acting. The order desk acting for a vendor or kitchen sets onBehalfOf. */
export interface Actor {
  who: string;
  onBehalfOf?: string;
}

export interface MarketRepo {
  listProperties(): Promise<Property[]>;
  getProperty(id: string): Promise<Property | null>;
  listVendors(): Promise<Vendor[]>;
  /** Products this property can buy, at its own prices (account price lists come later). */
  listProducts(propertyId: string): Promise<Product[]>;

  placeOrder(cart: Cart, placedBy: string): Promise<PlaceOrderResult>;
  /** A buyer's orders, newest first. */
  listOrders(propertyId: string): Promise<Order[]>;
  /** Returns null if the order doesn't belong to this property. */
  getOrder(propertyId: string, orderId: string): Promise<{ order: Order; vendorOrders: VendorOrder[] } | null>;
  /** Every order of this property with its vendor orders, in the same order as listOrders — one call instead of one per order. */
  listOrdersFull(propertyId: string): Promise<{ order: Order; vendorOrders: VendorOrder[] }[]>;

  /** A vendor's queue — only its own vendor orders. */
  listVendorOrders(vendorId: string): Promise<VendorOrder[]>;
  getVendorOrder(vendorId: string, vendorOrderId: string): Promise<VendorOrder | null>;
  /** Flow 2: the vendor (or the order desk for it) confirms. Validates; throws with a plain-English reason. */
  confirmVendorOrder(vendorId: string, vendorOrderId: string, input: ConfirmInput, actor: Actor): Promise<VendorOrder>;

  /** Flow 3: the chef (or the order desk with the chef) answers one change. */
  answerChange(propertyId: string, vendorOrderId: string, target: AnswerTarget, actor: Actor): Promise<void>;
  /** Flow 3: answer everything pending on an order with the no-answer rule (order desk, or the scheduled job). */
  applyNineThirtyRule(orderId: string, actor: Actor): Promise<number>;
  /** Scheduled jobs (later: Supabase cron). Today: the no-answer rule on every order past 3 pm. Returns how many vendor orders changed. */
  runDueJobs(now: Date): Promise<number>;

  /** Flow 4: record box counts (vendor drop, ferry/barge left, driver collected / handed over).
   *  A vendor may only record its own drops (pass vendorId). Mismatches create Problems. */
  recordCheckpoints(entries: CheckpointEntry[], actor: Actor, scope?: { vendorId?: string }): Promise<{ mismatches: number }>;
  /** Driver at Gun Creek: no property boat yet. Creates a Problem for the order desk. */
  reportNoBoat(propertyId: string, deliveryDate: string, actor: Actor): Promise<void>;
  /** Flow 4: the kitchen checks in one vendor's delivery. Problem lines become credit requests. */
  checkIn(propertyId: string, vendorOrderId: string, input: CheckInInput, actor: Actor): Promise<VendorOrder>;
  /** The vendor approves or disputes a credit request. */
  answerCredit(vendorId: string, vendorOrderId: string, creditId: string, decision: "approved" | "disputed", actor: Actor, disputeReason?: string): Promise<void>;
  listProblems(): Promise<Problem[]>;
  sortProblem(problemId: string, resolution: string, actor: Actor): Promise<void>;
  /** Post a note to an order's messages (reminders, recount requests). */
  logOrderEvent(orderId: string, text: string, actor: Actor): Promise<void>;

  // ── Flow 5: money ──
  /** Card on file (a processor token). Demo: set directly; real: the processor's hosted page. */
  getCard(propertyId: string): Promise<CardOnFile | null>;
  setCard(propertyId: string, card: CardOnFile | null, actor: Actor): Promise<void>;
  /** A buyer's card charges and refunds; omit propertyId for the order desk (all). */
  listCardCharges(propertyId?: string): Promise<CardCharge[]>;
  retryCharge(chargeId: string, actor: Actor): Promise<CardCharge>;
  /** Order desk: a kitchen's bank transfer arrived — mark these owed charges paid, with the transfer reference (trial: no cards). */
  markChargesPaid(chargeIds: string[], ref: string, actor: Actor): Promise<number>;
  /** Weekly adjustments: refunds / top-ups for settled order-days. force = don't wait for the week to end. */
  runAdjustments(actor: Actor, force?: boolean): Promise<number>;
  /** Order desk decides a credit the vendor disputed or didn't answer in 48 h. */
  decideCredit(vendorOrderId: string, creditId: string, decision: "approved" | "rejected", actor: Actor): Promise<void>;
  /** Month-end pay runs for a property (buyer), or every run (order desk). */
  listPaymentRuns(propertyId?: string): Promise<PaymentRun[]>;
  /** Runs that pay this vendor, with only the vendor's own line. */
  listPaymentRunsForVendor(vendorId: string): Promise<PaymentRun[]>;
  approvePaymentRun(propertyId: string, month: string, actor: Actor): Promise<PaymentRun>;
  markRunSent(propertyId: string, runId: string, actor: Actor): Promise<void>;
  markReceived(vendorId: string, runId: string, actor: Actor): Promise<void>;

  /** Order desk only: every order (team screens). */
  listAllOrders(): Promise<Order[]>;
  /** Order desk only: every vendor order (team screens). */
  listAllVendorOrders(): Promise<VendorOrder[]>;
  /** Order desk: log a reminder sent to the kitchen to answer changes. */
  remindBuyer(orderId: string, actor: Actor): Promise<void>;
  /** Order desk: log a reminder sent to the vendor. */
  remindVendor(vendorOrderId: string, actor: Actor): Promise<void>;
  /** Order desk: move one vendor's shipment (the day after, a backup sailing, barge → Speedy's) before it leaves.
   *  The buyer is never charged twice for a move; the weekly adjustment settles the service charge. */
  moveShipment(vendorOrderId: string, move: Move, actor: Actor): Promise<VendorOrder>;
  /** Vendor missed the 10:40 (30/12): it puts its boxes on a later sailing the same day, before that drop time. */
  chooseLaterSailing(vendorId: string, vendorOrderId: string, to: (typeof vendorLaterSailings)[number], actor: Actor): Promise<VendorOrder>;

  /** Demo only: wipe orders. */
  resetDemo(): Promise<void>;
  /** Subscribe to any data change (for refreshing lists). Returns unsubscribe. */
  subscribe(fn: () => void): () => void;
}

/** NEXT_PUBLIC_DATA_SOURCE=supabase → the real database through the API; otherwise the browser demo. */
export function getRepo(): MarketRepo {
  return activeSource() === "supabase" ? httpRepo : mockRepo;
}
