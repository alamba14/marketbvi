// Dummy-data implementation of MarketRepo. Orders live in the browser's
// localStorage so the buyer and vendor screens share them in one demo.
import { minimumShortfalls, planOrder, vendorConfirmBy } from "@/domain/planner";
import { usd } from "@/domain/money";
import type { Order, OrderLine, VendorOrder } from "@/domain/types";
import type { MarketRepo } from "../repo";
import { products, properties, vendors } from "./seed";

const KEY = "mbvi-dev-v1";

interface DB {
  nextOrderNo: number;
  orders: Order[];
  vendorOrders: VendorOrder[];
}

const empty = (): DB => ({ nextOrderNo: 3001, orders: [], vendorOrders: [] });
const listeners = new Set<() => void>();
let memory: DB | null = null;

function load(): DB {
  if (typeof window === "undefined") return memory ?? (memory = empty());
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as DB) : empty();
  } catch {
    return memory ?? (memory = empty());
  }
}

function save(db: DB) {
  memory = db;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage unavailable — keep in memory */
  }
  listeners.forEach((fn) => fn());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => e.key === KEY && listeners.forEach((fn) => fn()));
}

const vendorCode = (vendorId: string) => vendors.find((v) => v.id === vendorId)?.short ?? vendorId.slice(0, 2).toUpperCase();

export const mockRepo: MarketRepo = {
  async listProperties() {
    return properties;
  },
  async getProperty(id) {
    return properties.find((p) => p.id === id) ?? null;
  },
  async listVendors() {
    return vendors;
  },
  async listProducts() {
    return products;
  },

  async placeOrder(cart, placedBy) {
    const property = properties.find((p) => p.id === cart.propertyId);
    if (!property) throw new Error("Unknown property");
    if (!cart.deliveryDate) throw new Error("Pick a delivery day");
    const lines = cart.lines.filter((l) => l.qty > 0);
    if (lines.length === 0) throw new Error("Your order is empty");

    const plan = planOrder({ property, vendors, products, lines, requestedDate: cart.deliveryDate });
    const shipments = plan.shipments.filter((s) => !s.excluded);
    if (shipments.length === 0) throw new Error("None of these vendors can deliver to you — ask the order desk");

    const short = minimumShortfalls(shipments, vendors);
    if (short.length) throw new Error(short.map((m) => `${m.vendorName} needs ${usd(m.missing)} more to reach its ${usd(m.minimum)} minimum`).join(". "));

    const db = load();
    const orderId = `MB-${db.nextOrderNo}`;
    const now = new Date().toISOString();

    const vendorOrders: VendorOrder[] = shipments.map((shipment) => {
      const vLines: OrderLine[] = lines
        .map((l) => ({ l, p: products.find((x) => x.id === l.productId)! }))
        .filter(({ p }) => p && p.vendorId === shipment.vendorId)
        .map(({ l, p }, i) => ({ id: `${orderId}-${vendorCode(p.vendorId)}-${i + 1}`, productId: p.id, name: p.name, pack: p.pack, unit: p.unit, qtyOrdered: l.qty, price: p.price }));
      return {
        id: `${orderId}-${vendorCode(shipment.vendorId)}`,
        orderId,
        vendorId: shipment.vendorId,
        propertyId: property.id,
        status: "sent",
        shipment,
        lines: vLines,
        note: cart.notes[shipment.vendorId] ?? "",
        confirmBy: vendorConfirmBy(shipment.deliveryDate).toISOString(),
      };
    });

    const order: Order = {
      id: orderId,
      propertyId: property.id,
      placedBy,
      placedAt: now,
      requestedDate: cart.deliveryDate,
      status: "ordered",
      vendorOrderIds: vendorOrders.map((v) => v.id),
      estimatedCharges: plan.charges,
      events: [
        { at: now, who: placedBy, text: `Order sent to ${vendorOrders.length} vendor${vendorOrders.length === 1 ? "" : "s"}` },
        ...shipments.filter((s) => s.note).map((s) => ({ at: now, who: "MarketBVI planner", text: s.note! })),
      ],
    };

    save({ nextOrderNo: db.nextOrderNo + 1, orders: [order, ...db.orders], vendorOrders: [...vendorOrders, ...db.vendorOrders] });
    return { order, vendorOrders };
  },

  async listOrders(propertyId) {
    return load().orders.filter((o) => o.propertyId === propertyId);
  },
  async getOrder(propertyId, orderId) {
    const db = load();
    const order = db.orders.find((o) => o.id === orderId && o.propertyId === propertyId);
    if (!order) return null;
    return { order, vendorOrders: db.vendorOrders.filter((v) => v.orderId === orderId) };
  },

  async listVendorOrders(vendorId) {
    return load().vendorOrders.filter((v) => v.vendorId === vendorId);
  },
  async getVendorOrder(vendorId, vendorOrderId) {
    return load().vendorOrders.find((v) => v.id === vendorOrderId && v.vendorId === vendorId) ?? null;
  },

  async resetDemo() {
    save(empty());
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
