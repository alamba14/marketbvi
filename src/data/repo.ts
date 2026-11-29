// The ONLY data interface the UI uses. Today it's backed by dummy data in the
// browser (src/data/mock). When flows 1–5 work, add src/data/supabase and
// swap the implementation in getRepo() — the UI doesn't change.
import type { ConfirmInput } from "@/domain/confirm";
import type { Cart, Order, Product, Property, Vendor, VendorOrder } from "@/domain/types";
import { mockRepo } from "./mock/mockRepo";

export interface PlaceOrderResult {
  order: Order;
  vendorOrders: VendorOrder[];
}

export type AnswerTarget =
  | { lineId: string; choice: "fine" | "accept" | "decline" | "dont_send" }
  | { lineId: string; choice: "find_elsewhere"; productId: string; qty: number }
  | { day: true; choice: "accept" | "remove" };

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

  /** A vendor's queue — only its own vendor orders. */
  listVendorOrders(vendorId: string): Promise<VendorOrder[]>;
  getVendorOrder(vendorId: string, vendorOrderId: string): Promise<VendorOrder | null>;
  /** Flow 2: the vendor (or the order desk for it) confirms. Validates; throws with a plain-English reason. */
  confirmVendorOrder(vendorId: string, vendorOrderId: string, input: ConfirmInput, actor: Actor): Promise<VendorOrder>;

  /** Flow 3: the chef (or the order desk with the chef) answers one change. */
  answerChange(propertyId: string, vendorOrderId: string, target: AnswerTarget, actor: Actor): Promise<void>;
  /** Flow 3: answer everything pending on an order with the 9:30 rule (order desk, or the scheduled job). */
  applyNineThirtyRule(orderId: string, actor: Actor): Promise<number>;
  /** Scheduled jobs (later: Supabase cron). Today: the 9:30 rule on every order past 9:30 pm. Returns how many vendor orders changed. */
  runDueJobs(now: Date): Promise<number>;

  /** Order desk only: every order (team screens). */
  listAllOrders(): Promise<Order[]>;
  /** Order desk only: every vendor order (team screens). */
  listAllVendorOrders(): Promise<VendorOrder[]>;
  /** Order desk: log a reminder sent to the kitchen to answer changes. */
  remindBuyer(orderId: string, actor: Actor): Promise<void>;
  /** Order desk: log a reminder sent to the vendor. */
  remindVendor(vendorOrderId: string, actor: Actor): Promise<void>;

  /** Demo only: wipe orders. */
  resetDemo(): Promise<void>;
  /** Subscribe to any data change (for refreshing lists). Returns unsubscribe. */
  subscribe(fn: () => void): () => void;
}

export function getRepo(): MarketRepo {
  return mockRepo;
}
