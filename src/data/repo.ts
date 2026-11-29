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

  /** Order desk only: every vendor order (team screens). */
  listAllVendorOrders(): Promise<VendorOrder[]>;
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
