// Dummy-data implementation of MarketRepo. Orders live in the browser's
// localStorage so the buyer and vendor screens share them in one demo.
import { minimumShortfalls, orderCutoff, planOrder, vendorConfirmBy } from "@/domain/planner";
import { usd } from "@/domain/money";
import { applyConfirmation, changeCount, chargesForVendorOrders, describeChange } from "@/domain/confirm";
import { answerDay, answerLine, applyNineThirtyRule, describeAnswer, describeDayAnswer, elsewhereMinimumShortfall, missingQty, nineThirtyDue, sameDayVendorOrder } from "@/domain/answers";
import type { OrderEvent } from "@/domain/types";
import { formatDay } from "@/domain/dates";
import type { Order, OrderLine, VendorOrder } from "@/domain/types";
import type { MarketRepo } from "../repo";
import { products, properties, vendors } from "./seed";

const KEY = "mbvi-dev-v3"; // bump when the stored shape changes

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

const NINE_THIRTY = "MarketBVI · 9:30 rule";

/** Recalculate an order after any vendor-order change: charges and status. */
function refreshOrder(order: Order, vendorOrders: VendorOrder[], events: OrderEvent[]): Order {
  const mine = vendorOrders.filter((v) => v.orderId === order.id);
  const live = mine.filter((v) => v.status !== "removed");
  return {
    ...order,
    vendorOrderIds: mine.map((v) => v.id),
    status: live.length > 0 && live.every((v) => v.status !== "sent") ? "confirmed" : "ordered",
    estimatedCharges: chargesForVendorOrders(mine),
    events: [...order.events, ...events],
  };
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
    if (new Date() >= orderCutoff(cart.deliveryDate)) throw new Error(`Orders for ${formatDay(cart.deliveryDate)} have closed — pick another day`);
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
        .map(({ l, p }, i) => ({ id: `${orderId}-${vendorCode(p.vendorId)}-${i + 1}`, productId: p.id, name: p.name, pack: p.pack, unit: p.unit, qtyOrdered: l.qty, price: p.price, qtyConfirmed: null, change: null, answer: null }));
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
        confirmedAt: null,
        confirmedBy: null,
        boxesPacked: null,
        heavyBoxesPacked: null,
        newDayOffer: null,
        newDayAnswer: null,
        vendorNote: "",
        reminders: 0,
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

  async confirmVendorOrder(vendorId, vendorOrderId, input, actor) {
    const db = load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId && v.vendorId === vendorId);
    if (!vo) throw new Error("Order not found");
    const vendor = vendors.find((v) => v.id === vendorId)!;
    const now = new Date().toISOString();
    const next = applyConfirmation(vo, input, vendor, actor.onBehalfOf ? `${actor.who} for ${actor.onBehalfOf}` : actor.who, now);
    const vendorOrders = db.vendorOrders.map((v) => (v.id === next.id ? next : v));

    const order = db.orders.find((o) => o.id === vo.orderId)!;
    const n = changeCount(next);
    const changes = next.lines.map(describeChange).filter(Boolean) as string[];
    if (next.newDayOffer) changes.push(`Can't make ${formatDay(next.shipment.deliveryDate)} — offers ${formatDay(next.newDayOffer)}`);
    const text =
      `${vendor.name} confirmed` +
      (n ? ` with ${n} change${n === 1 ? "" : "s"}: ${changes.join("; ")}` : "") +
      ` · ${next.boxesPacked} box${next.boxesPacked === 1 ? "" : "es"} packed` +
      (next.vendorNote ? ` · “${next.vendorNote}”` : "");
    const updated = refreshOrder(order, vendorOrders, [{ at: now, who: actor.who, ...(actor.onBehalfOf ? { onBehalfOf: actor.onBehalfOf } : {}), text }]);
    save({ ...db, vendorOrders, orders: db.orders.map((o) => (o.id === order.id ? updated : o)) });
    return next;
  },

  async answerChange(propertyId, vendorOrderId, target, actor) {
    const db = load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId && v.propertyId === propertyId);
    if (!vo) throw new Error("Order not found");
    const order = db.orders.find((o) => o.id === vo.orderId)!;
    const property = properties.find((p) => p.id === propertyId)!;
    const vendor = vendors.find((v) => v.id === vo.vendorId)!;
    const at = new Date().toISOString();
    const by = actor.onBehalfOf ? `${actor.who} for ${actor.onBehalfOf}` : actor.who;
    let vendorOrders = db.vendorOrders;
    let text: string;

    if ("day" in target) {
      const next = answerDay(vo, { choice: target.choice, by, at });
      vendorOrders = vendorOrders.map((v) => (v.id === next.id ? next : v));
      text = target.choice === "accept" ? `${vendor.name}: new day ${formatDay(next.shipment.deliveryDate)} accepted` : `${vendor.name} removed from this order`;
    } else if (target.choice === "find_elsewhere") {
      const line = vo.lines.find((l) => l.id === target.lineId);
      if (!line) throw new Error("Line not found");
      const product = products.find((p) => p.id === target.productId);
      if (!product || product.vendorId === vo.vendorId) throw new Error("Pick a product from another vendor");
      if (!missingQty(line)) throw new Error("Nothing is missing on this line");
      if (!(target.qty > 0) || target.qty > 999) throw new Error("Check the quantity");
      const plan = planOrder({ property, vendors, products, lines: [{ productId: product.id, qty: target.qty }], requestedDate: vo.shipment.deliveryDate });
      const sh = plan.shipments[0];
      if (!sh || sh.excluded || sh.deliveryDate !== vo.shipment.deliveryDate) throw new Error("That vendor can't deliver on the same day");

      // Add to that vendor's order for this order and day, or open a new vendor order. Either way it needs (re)confirming.
      const existing = sameDayVendorOrder(vendorOrders, vo.orderId, product.vendorId, vo.shipment.deliveryDate);
      const otherVendor = vendors.find((v) => v.id === product.vendorId)!;
      const short = elsewhereMinimumShortfall(otherVendor, product, target.qty, existing);
      if (short > 0) throw new Error(`${otherVendor.name}'s minimum is ${usd(otherVendor.minimumOrder)} — add ${usd(short)} more, or pick another vendor`);
      const newLine = (voId: string, i: number) => ({
        id: `${voId}-${i}`, productId: product.id, name: product.name, pack: product.pack, unit: product.unit,
        qtyOrdered: target.qty, price: product.price, qtyConfirmed: null, change: null, answer: null, addedFor: line.id,
      });
      let targetId: string;
      if (existing) {
        targetId = existing.id;
        vendorOrders = vendorOrders.map((v) =>
          v.id === existing.id ? { ...v, status: "sent" as const, confirmedAt: null, lines: [...v.lines, newLine(v.id, v.lines.length + 1)] } : v,
        );
      } else {
        const base = `${vo.orderId}-${vendorCode(product.vendorId)}`;
        targetId = vendorOrders.some((v) => v.id === base) ? `${base}-2` : base;
        vendorOrders = [
          {
            id: targetId, orderId: vo.orderId, vendorId: product.vendorId, propertyId, status: "sent", shipment: sh,
            lines: [newLine(targetId, 1)], note: `Instead of ${line.name} short at ${vendor.name}`,
            confirmBy: vendorConfirmBy(sh.deliveryDate).toISOString(), confirmedAt: null, confirmedBy: null,
            boxesPacked: null, heavyBoxesPacked: null, newDayOffer: null, newDayAnswer: null, vendorNote: "", reminders: 0,
          },
          ...vendorOrders,
        ];
      }
      const answered = answerLine(vo, line.id, {
        choice: "find_elsewhere", by, at,
        elsewhere: { vendorId: product.vendorId, productId: product.id, name: product.name, qty: target.qty, unit: product.unit, vendorOrderId: targetId },
      });
      vendorOrders = vendorOrders.map((v) => (v.id === answered.id ? answered : v));
      const other = vendors.find((v) => v.id === product.vendorId)!;
      text = `${line.name}: finding elsewhere — ${target.qty} ${product.unit} ${product.name} added to ${other.name} (needs ${other.name} to confirm)`;
    } else {
      const next = answerLine(vo, target.lineId, { choice: target.choice, by, at });
      vendorOrders = vendorOrders.map((v) => (v.id === next.id ? next : v));
      const l = next.lines.find((x) => x.id === target.lineId)!;
      text = `${vendor.name} · ${describeChange(l)} → ${describeAnswer(l)}`;
    }

    const event: OrderEvent = { at, who: actor.who, ...(actor.onBehalfOf ? { onBehalfOf: actor.onBehalfOf } : {}), text };
    save({ ...db, vendorOrders, orders: db.orders.map((o) => (o.id === order.id ? refreshOrder(o, vendorOrders, [event]) : o)) });
  },

  async applyNineThirtyRule(orderId, actor) {
    const db = load();
    const at = new Date().toISOString();
    let changed = 0;
    const events: OrderEvent[] = [];
    const vendorOrders = db.vendorOrders.map((v) => {
      if (v.orderId !== orderId) return v;
      const next = applyNineThirtyRule(v, NINE_THIRTY, at);
      if (next === v) return v;
      changed++;
      const vendor = vendors.find((x) => x.id === v.vendorId)!;
      const lines = next.lines.filter((l, i) => l.answer && !v.lines[i].answer).map((l) => `${describeChange(l)} → ${describeAnswer(l)}`);
      if (next.newDayAnswer && !v.newDayAnswer) lines.push(describeDayAnswer(next)!);
      events.push({ at, who: actor.who, ...(actor.onBehalfOf ? { onBehalfOf: actor.onBehalfOf } : {}), text: `9:30 rule for ${vendor.name}: ${lines.join("; ")}` });
      return next;
    });
    if (!changed) return 0;
    save({ ...db, vendorOrders, orders: db.orders.map((o) => (o.id === orderId ? refreshOrder(o, vendorOrders, events) : o)) });
    return changed;
  },

  async runDueJobs(now) {
    const db = load();
    const due = [...new Set(db.vendorOrders.filter((v) => nineThirtyDue(v, now)).map((v) => v.orderId))];
    let n = 0;
    for (const orderId of due) n += await mockRepo.applyNineThirtyRule(orderId, { who: NINE_THIRTY });
    return n;
  },

  async listAllOrders() {
    return load().orders;
  },

  async listAllVendorOrders() {
    return load().vendorOrders;
  },

  async remindBuyer(orderId, actor) {
    const db = load();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    const property = properties.find((p) => p.id === order.propertyId)!;
    const at = new Date().toISOString();
    save({ ...db, orders: db.orders.map((o) => (o.id === orderId ? { ...o, events: [...o.events, { at, who: actor.who, text: `Reminder sent to ${property.name} to answer changes` }] } : o)) });
  },

  async remindVendor(vendorOrderId, actor) {
    const db = load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId);
    if (!vo) throw new Error("Order not found");
    const vendor = vendors.find((v) => v.id === vo.vendorId)!;
    const now = new Date().toISOString();
    save({
      ...db,
      vendorOrders: db.vendorOrders.map((v) => (v.id === vendorOrderId ? { ...v, reminders: v.reminders + 1 } : v)),
      orders: db.orders.map((o) => (o.id === vo.orderId ? { ...o, events: [...o.events, { at: now, who: actor.who, text: `Reminder sent to ${vendor.name} to confirm` }] } : o)),
    });
  },

  async resetDemo() {
    save(empty());
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
