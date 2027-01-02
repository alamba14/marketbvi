// The business logic behind MarketRepo, independent of where data lives.
// Each command is one unit of work: load a snapshot, apply the domain rules,
// commit what changed. Stores: src/data/mock/localStore (browser, dummy data)
// and src/data/supabase (Postgres). Behaviour is covered by src/domain/*.test.ts.
import { answerSettings } from "@/domain/settings";
import { lastCallFor, minimumShortfalls, planOrder, vendorConfirmBy } from "@/domain/planner";
import { gunCreekShare, usd } from "@/domain/money";
import { applyConfirmation, confirmStep, proposeConfirmation, changeCount, weighedLines, weighedNote, chargesForVendorOrders, describeChange } from "@/domain/confirm";
import { answerDeadline, answerDay, answerLine, applyNineThirtyRule, describeAnswer, describeDayAnswer, elsewhereMinimumShortfall, missingQty, nineThirtyDue, nothingToSend, sameDayVendorOrder, ruleName } from "@/domain/answers";
import type { CardCharge, CardOnFile, OrderEvent, Problem } from "@/domain/types";
import { adjustmentsDue, settled, buildPaymentRun, previewDateFor, chargeDue, monthLabel, orderDayCharge, orderDays } from "@/domain/settle";
import { paySettings, plannerSettings } from "@/domain/settings";
import { poNumbersFor } from "@/domain/po";
import type { CardProcessor } from "./cardProcessor";
import { nextStage, earliestDrop, answerCredit, applyCheckIn, checkInTime, autoAcceptDue, autoAcceptInput, etaMessage, lastCount, packedCount, recordCheckpoint, reasonLabel, stageLabel, nothingToDeliver } from "@/domain/delivery";
import { deliverySettings, plannedSailings, vendorLaterSailings } from "@/domain/settings";
import { formatDay, formatTime, friendlyTime, todayISO, marketClosedOn, tortolaInstant } from "@/domain/dates";
import type { Order, OrderLine, VendorOrder } from "@/domain/types";
import { moveShipment as planMove } from "@/domain/reroute";
import { productsFor, worldMismatch } from "@/domain/rehearsal";
import { possessive } from "@/domain/words";
import { holdText } from "@/domain/setup";
import type { MarketRepo } from "../repo";
import type { Catalog, DB, Store } from "./store";

export type MarketService = Omit<MarketRepo, "resetDemo" | "subscribe">;

export function createMarketService(store: Store, catalog: Catalog, processor: CardProcessor): MarketService {
const { properties, vendors, products } = catalog;

const NINE_THIRTY = `MarketBVI · ${ruleName()}`;

function orderStatus(all: VendorOrder[]): Order["status"] {
  if (all.length === 0) return "ordered";
  // A vendor with nothing to deliver (every line out) doesn't hold the order back.
  const live = all.filter((v) => !nothingToDeliver(v));
  if (live.length === 0) return "confirmed";
  if (live.every((v) => v.status === "checked_in")) return "checked_in";
  if (live.every((v) => v.status === "handed_over" || v.status === "checked_in")) return "arrived";
  if (live.some((v) => ["dropped", "in_transit", "handed_over", "checked_in"].includes(v.status))) return "on_the_way";
  if (live.every((v) => v.status !== "sent")) return "confirmed";
  return "ordered";
}

const actorFields = (actor: { who: string; onBehalfOf?: string }) => ({ who: actor.who, ...(actor.onBehalfOf ? { onBehalfOf: actor.onBehalfOf } : {}) });

/** Recalculate an order after any vendor-order change: charges and status. */
function refreshOrder(order: Order, vendorOrders: VendorOrder[], events: OrderEvent[]): Order {
  const mine = vendorOrders.filter((v) => v.orderId === order.id);
  const live = mine.filter((v) => v.status !== "removed");
  return {
    ...order,
    vendorOrderIds: mine.map((v) => v.id),
    status: orderStatus(live),
    estimatedCharges: chargesForVendorOrders(mine, vendorOrders.filter((v) => v.propertyId === order.propertyId && v.orderId !== order.id)),
    events: [...order.events, ...events],
  };
}

const cardLabel = (c: CardOnFile | null) => (c ? `${c.brand} •••• ${c.last4}` : "no card");

function attemptCharge(db: DB, ch: CardCharge, at: string): CardCharge {
  // Trial (founder 11/12): no card processing. The charge is worked out and recorded exactly the same, as owed by bank transfer.
  if (paySettings.collectBy === "bank_transfer")
    return { ...ch, attempts: ch.attempts + 1, lastAttemptAt: at, card: "Bank transfer", status: "owed", processorRef: undefined, failReason: undefined, firstFailedAt: undefined };
  const card = db.cards[ch.propertyId] ?? null;
  const r = processor.charge(card, ch.amount);
  return {
    ...ch,
    attempts: ch.attempts + 1,
    lastAttemptAt: at,
    card: cardLabel(card),
    status: r.ok ? (ch.amount < 0 ? "refunded" : "charged") : "failed",
    processorRef: r.ref,
    failReason: r.ok ? undefined : r.reason,
    firstFailedAt: r.ok ? ch.firstFailedAt : (ch.firstFailedAt ?? at),
  };
}

/** Who the charge lines in the order history are from. Bank-transfer trial: no card is mentioned (QA 25/12). */
const CHARGES_WHO = paySettings.collectBy === "bank_transfer" ? "MarketBVI · charges" : "MarketBVI · card";

function chargeText(c: CardCharge): string {
  const parts = [c.kind === "transport" ? "" : `service ${usd(c.service)}`, c.gunCreek ? `transport ${usd(c.gunCreek)}` : "", c.freight ? `freight ${usd(c.freight)}` : "", c.cardFee ? `card fee ${usd(c.cardFee)}` : ""].filter(Boolean).join(", ");
  if (c.status === "failed") return `Card charge of ${usd(c.amount)} failed (${c.failReason}). The order still goes out; we retry tomorrow and tell your approver.`;
  if (c.status === "owed")
    return c.amount < 0
      ? `${usd(-c.amount)} credited to your MarketBVI account${c.deliveryDate ? ` for ${formatDay(c.deliveryDate)}` : ""}: ${parts}`
      : `${usd(c.amount)} recorded for ${c.deliveryDate ? formatDay(c.deliveryDate) : "this order"}, to pay MarketBVI by bank transfer: ${parts}`;
  return `${usd(c.amount)} charged to ${c.card} for ${c.deliveryDate ? formatDay(c.deliveryDate) : "this order"}: ${parts}`;
}

/** Charge every order-day that is due (all vendors confirmed, or the 3 pm answer deadline passed). Mutates and returns db. */
function chargeDueOrderDays(db: DB, now: Date): { db: DB; n: number } {
  const at = now.toISOString();
  let n = 0;
  for (const day of orderDays(db.vendorOrders)) {
    if (db.cardCharges.some((c) => c.kind === "order" && c.orderId === day.orderId && c.deliveryDate === day.deliveryDate)) continue;
    if (!chargeDue(day, now)) continue;
    const base = orderDayCharge(day, db.vendorOrders.filter((v) => v.propertyId === day.propertyId && v.orderId !== day.orderId));
    const ch = attemptCharge(db, { id: `CC-${day.orderId}-${day.deliveryDate}`, propertyId: day.propertyId, kind: "order", orderId: day.orderId, deliveryDate: day.deliveryDate, ...base, status: "pending", attempts: 0, lastAttemptAt: at }, at);
    db = {
      ...db,
      cardCharges: [ch, ...db.cardCharges],
      orders: db.orders.map((o) => (o.id === day.orderId ? { ...o, events: [...o.events, { at, who: CHARGES_WHO, text: chargeText(ch) }] } : o)),
    };
    n++;
  }
  return { db, n };
}

const vendorCode = (vendorId: string) => vendors.find((v) => v.id === vendorId)?.short ?? vendorId.slice(0, 2).toUpperCase();

const service: MarketService = {
  async listProperties() {
    return properties;
  },
  async getProperty(id) {
    return properties.find((p) => p.id === id) ?? null;
  },
  async listVendors() {
    return vendors;
  },
  async listProducts(propertyId) {
    return productsFor(properties.find((p) => p.id === propertyId), vendors, products).filter((p) => !p.removed);
  },

  async placeOrder(cart, placedBy) {
    const property = properties.find((p) => p.id === cart.propertyId);
    if (!property) throw new Error("Unknown property");
    if (property.hold) throw new Error(holdText(property));
    if (!cart.deliveryDate) throw new Error("Pick a delivery day");
    const shut = marketClosedOn(cart.deliveryDate);
    if (shut) throw new Error(`MarketBVI doesn't deliver on ${formatDay(cart.deliveryDate)} (${shut}). Pick another day.`);
    if (new Date() >= lastCallFor(cart.deliveryDate)) throw new Error(`Orders for ${formatDay(cart.deliveryDate)} have closed — pick another day`);
    const lines = cart.lines.filter((l) => l.qty > 0);
    if (lines.length === 0) throw new Error("Your order is empty");
    const gone = lines.map((l) => products.find((p) => p.id === l.productId)).find((p) => !p || p.removed);
    if (gone !== undefined) throw new Error(`${gone?.name ?? "A product"} is no longer sold. Remove it from your order and send again.`);
    for (const l of lines) {
      const v = vendors.find((x) => x.id === products.find((p) => p.id === l.productId)?.vendorId);
      const mismatch = v && worldMismatch(property, v);
      if (mismatch) throw new Error(mismatch);
    }
    const failedLong = (await store.load()).cardCharges.find(
      (c) => c.propertyId === property.id && c.status === "failed" && Date.now() - Date.parse(c.firstFailedAt ?? c.lastAttemptAt) >= paySettings.pauseOrdersAfterFailedDays * 86_400_000,
    );
    if (failedLong) throw new Error("New orders are paused: a card charge has failed for 3 days. Update your card in Pay.");

    const placedAt = new Date();
    const plan = planOrder({ property, vendors, products, lines, requestedDate: cart.deliveryDate, now: placedAt });
    // Never send part of an order silently: a vendor whose orders have closed is removed or moved by the chef.
    const tooLate = plan.shipments.filter((s) => s.tooLate);
    if (tooLate.length) throw new Error(tooLate.map((s) => s.note).join(" "));
    // Lines a vendor can't deliver (e.g. no barge for this kitchen): the chef removes them first, nothing is dropped silently.
    const cannot = plan.shipments.filter((s) => s.excluded);
    if (cannot.length) throw new Error(cannot.map((s) => s.note).filter(Boolean).join(" ") || "Some vendors can't deliver this order. Remove their items first.");
    const shipments = plan.shipments.filter((s) => !s.excluded);
    if (shipments.length === 0) throw new Error("None of these vendors can deliver to you — ask the order desk");

    const short = minimumShortfalls(shipments, vendors);
    if (short.length) throw new Error(short.map((m) => `${m.vendorName} needs ${usd(m.missing)} more to reach its ${usd(m.minimum)} minimum`).join(". "));

    const db = await store.load();
    const orderNo = await store.nextOrderNo(db);
    const orderId = `MB-${orderNo}`;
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
        confirmBy: vendorConfirmBy(shipment.deliveryDate, plannerSettings, placedAt).toISOString(),
        confirmedAt: null,
        confirmedBy: null,
        boxesPacked: null,
        heavyBoxesPacked: null,
        newDayOffer: null,
        newDayAnswer: null,
        vendorNote: "",
        reminders: 0,
        checkpoints: [],
        checkIn: null,
        credits: [],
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
      // Same as the cart showed: the Gun Creek trip is shared with this kitchen's earlier orders on the same sailing.
      estimatedCharges: chargesForVendorOrders(vendorOrders, db.vendorOrders.filter((v) => v.propertyId === property.id)),
      events: [
        { at: now, who: placedBy, text: `Order sent to ${vendorOrders.length} vendor${vendorOrders.length === 1 ? "" : "s"}` },
        ...shipments.filter((s) => s.note).map((s) => ({ at: now, who: "MarketBVI planner", text: s.note! })),
      ],
    };

    // The kitchen's PO number on each vendor's part (founder, 15/12): their series, the chef's typed number, or ours.
    const pos = poNumbersFor(property, vendorOrders.map((v) => ({ id: v.id, vendorShort: vendorCode(v.vendorId) })), db.vendorOrders, cart.po);
    const numbered = vendorOrders.map((v, i) => (pos[i] ? { ...v, poNumber: pos[i] } : v));

    await store.commit(db, { ...db, nextOrderNo: orderNo + 1, orders: [order, ...db.orders], vendorOrders: [...numbered, ...db.vendorOrders] });
    return { order, vendorOrders: numbered };
  },

  async listOrders(propertyId) {
    return (await store.load()).orders.filter((o) => o.propertyId === propertyId);
  },
  async getOrder(propertyId, orderId) {
    const db = await store.load();
    const order = db.orders.find((o) => o.id === orderId && o.propertyId === propertyId);
    if (!order) return null;
    return { order, vendorOrders: db.vendorOrders.filter((v) => v.orderId === orderId) };
  },

  async listOrdersFull(propertyId) {
    const db = await store.load();
    const byOrder = new Map<string, VendorOrder[]>();
    for (const v of db.vendorOrders) byOrder.set(v.orderId, [...(byOrder.get(v.orderId) ?? []), v]);
    return db.orders.filter((o) => o.propertyId === propertyId).map((order) => ({ order, vendorOrders: byOrder.get(order.id) ?? [] }));
  },

  async listVendorOrders(vendorId) {
    return (await store.load()).vendorOrders.filter((v) => v.vendorId === vendorId);
  },
  async getVendorOrder(vendorId, vendorOrderId) {
    return (await store.load()).vendorOrders.find((v) => v.id === vendorOrderId && v.vendorId === vendorId) ?? null;
  },

  async confirmVendorOrder(vendorId, vendorOrderId, input, actor) {
    const db = await store.load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId && v.vendorId === vendorId);
    if (!vo) throw new Error("Order not found");
    const vendor = vendors.find((v) => v.id === vendorId)!;
    // Late confirmations and changes are allowed until the boxes are dropped (founder, 4/12) — and said so.
    if (vo.checkpoints.length) throw new Error("The boxes are already dropped — call the order desk to change this order");
    // A delivery day that has passed can't be confirmed any more (it would start a card charge for nothing): the desk moves it.
    if (todayISO(new Date()) > vo.shipment.deliveryDate)
      throw new Error(`The delivery day (${formatDay(vo.shipment.deliveryDate)}) has passed. Call the order desk to move this order to another day.`);
    const now = new Date().toISOString();
    const late = Date.parse(now) > Date.parse(vo.confirmBy);
    const step = confirmStep(vo, input, vendor, actor.who, !!actor.onBehalfOf);
    const order = db.orders.find((o) => o.id === vo.orderId)!;
    if (step === "propose") {
      // First of two sign-offs (the vendor asked for two): kept aside, nothing changes for the kitchen yet.
      const proposed = proposeConfirmation(vo, input, vendor, actor.who, now, weighedLines(products));
      const vendorOrders = db.vendorOrders.map((v) => (v.id === proposed.id ? proposed : v));
      // Kitchens see this line too, so it says nothing is confirmed yet (QA 25/12: "packed and confirmed" read as done).
      const text = `${vendor.name} is checking the order: ${actor.who} counted it, a second person at ${vendor.name} approves next`;
      const updated = { ...order, events: [...order.events, { at: now, who: actor.who, text }] };
      await store.commit(db, { ...db, vendorOrders, orders: db.orders.map((o) => (o.id === order.id ? updated : o)) });
      return proposed;
    }
    const who = actor.onBehalfOf ? `${actor.who} for ${actor.onBehalfOf}` : step === "approve" ? `${vo.confirmDraft!.by}, approved by ${actor.who}` : actor.who;
    const next = applyConfirmation(vo, input, vendor, who, now, weighedLines(products));
    const vendorOrders = db.vendorOrders.map((v) => (v.id === next.id ? next : v));

    const n = changeCount(next);
    const changes = next.lines.map(describeChange).filter(Boolean) as string[];
    if (next.newDayOffer) changes.push(`Can't make ${formatDay(next.shipment.deliveryDate)} — offers ${formatDay(next.newDayOffer)}`);
    const text =
      (late ? `Late (after ${formatTime(new Date(vo.confirmBy))}): ` : "") +
      `${vendor.name} ${vo.confirmedAt ? "changed its confirmation" : "confirmed"}` +
      (n ? ` with ${n} change${n === 1 ? "" : "s"}: ${changes.join("; ")}` : "") +
      (next.lines.map(weighedNote).filter(Boolean).length ? ` · ${next.lines.map(weighedNote).filter(Boolean).join("; ")}` : "") +
      (next.boxesPacked == null ? " · boxes counted when packing" : ` · ${next.boxesPacked} box${next.boxesPacked === 1 ? "" : "es"} packed`) +
      (next.vendorNote ? ` · “${next.vendorNote}”` : "") +
      (step === "approve" ? ` · confirmed by ${vo.confirmDraft!.by}, approved by ${actor.who}` : "");
    const updated = refreshOrder(order, vendorOrders, [{ at: now, who: actor.who, ...(actor.onBehalfOf ? { onBehalfOf: actor.onBehalfOf } : {}), text }]);
    await store.commit(db, chargeDueOrderDays({ ...db, vendorOrders, orders: db.orders.map((o) => (o.id === order.id ? updated : o)) }, new Date()).db);
    return next;
  },

  async answerChange(propertyId, vendorOrderId, target, actor) {
    const db = await store.load();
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
      if (!answerSettings.findElsewhere) throw new Error("Finding it at another vendor isn't available yet. Choose “That's fine”.");
      const line = vo.lines.find((l) => l.id === target.lineId);
      if (!line) throw new Error("Line not found");
      const product = products.find((p) => p.id === target.productId);
      if (!product || product.vendorId === vo.vendorId) throw new Error("Pick a product from another vendor");
      const pv = vendors.find((v) => v.id === product.vendorId);
      const mismatch = pv && worldMismatch(property, pv);
      if (mismatch) throw new Error(mismatch);
      if (!missingQty(line)) throw new Error("Nothing is missing on this line");
      if (!(target.qty > 0) || target.qty > 999) throw new Error("Check the quantity");
      const plan = planOrder({ property, vendors, products, lines: [{ productId: product.id, qty: target.qty }], requestedDate: vo.shipment.deliveryDate });
      const sh = plan.shipments[0];
      if (!sh || sh.excluded || sh.deliveryDate !== vo.shipment.deliveryDate) throw new Error("That vendor can't deliver on the same day");

      // Add to that vendor's order for this order and day, or open a new vendor order. Either way it needs (re)confirming.
      const existing = sameDayVendorOrder(vendorOrders, vo.orderId, product.vendorId, vo.shipment.deliveryDate);
      const otherVendor = vendors.find((v) => v.id === product.vendorId)!;
      const short = elsewhereMinimumShortfall(otherVendor, product, target.qty, existing);
      if (short > 0) throw new Error(`${possessive(otherVendor.name)} minimum is ${usd(otherVendor.minimumOrder)} — add ${usd(short)} more, or pick another vendor`);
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
            checkpoints: [], checkIn: null, credits: [],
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

    // Every line answered and nothing left to send: this vendor drops out of the order (no empty box, no freight).
    const after = vendorOrders.find((v) => v.id === vo.id)!;
    if (nothingToSend(after)) {
      vendorOrders = vendorOrders.map((v) => (v.id === vo.id ? { ...v, status: "removed" as const } : v));
      text += ` · nothing left to send, ${vendor.name} removed from this order`;
    }
    // Answered after 3 pm (allowed until the drop, founder 4/12): said so, so the vendor packs the new answer.
    if (Date.parse(at) > answerDeadline(vo).getTime()) text = `Late (after ${friendlyTime(plannerSettings.changesAnswerBy)}): ${text}`;
    const event: OrderEvent = { at, who: actor.who, ...(actor.onBehalfOf ? { onBehalfOf: actor.onBehalfOf } : {}), text };
    await store.commit(db, { ...db, vendorOrders, orders: db.orders.map((o) => (o.id === order.id ? refreshOrder(o, vendorOrders, [event]) : o)) });
  },

  async applyNineThirtyRule(orderId, actor) {
    const db = await store.load();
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
      const empty = nothingToSend(next);
      events.push({ at, who: actor.who, ...(actor.onBehalfOf ? { onBehalfOf: actor.onBehalfOf } : {}), text: `${ruleName()} for ${vendor.name}: ${lines.join("; ")}${empty ? ` · nothing left to send, ${vendor.name} removed from this order` : ""}` });
      return empty ? { ...next, status: "removed" as const } : next;
    });
    if (!changed) return 0;
    await store.commit(db, { ...db, vendorOrders, orders: db.orders.map((o) => (o.id === orderId ? refreshOrder(o, vendorOrders, events) : o)) });
    return changed;
  },

  async runDueJobs(now) {
    const db = await store.load();
    const due = [...new Set(db.vendorOrders.filter((v) => nineThirtyDue(v, now)).map((v) => v.orderId))];
    let n = 0;
    for (const orderId of due) n += await service.applyNineThirtyRule(orderId, { who: NINE_THIRTY });
    // Card charges due at 3 pm for order-days where a vendor never confirmed; retry failed charges after 24 h.
    {
      const before = await store.load();
      let db2 = before;
      const r = chargeDueOrderDays(db2, now);
      db2 = r.db;
      n += r.n;
      const retry = db2.cardCharges.filter((c) => c.status === "failed" && now.getTime() - Date.parse(c.lastAttemptAt) >= paySettings.retryFailedChargeHours * 3600_000);
      for (const c of retry) {
        const next = attemptCharge(db2, c, now.toISOString());
        db2 = { ...db2, cardCharges: db2.cardCharges.map((x) => (x.id === c.id ? next : x)) };
        n++;
      }
      if (r.n || retry.length) await store.commit(before, db2);
    }
    // 48 h rule: deliveries not checked in are accepted as delivered.
    for (const vo of (await store.load()).vendorOrders.filter((v) => autoAcceptDue(v, now))) {
      await service.checkIn(vo.propertyId, vo.id, autoAcceptInput(vo), { who: "MarketBVI · 48 h rule" });
      n++;
    }
    // Weekly adjustments, once the week is over.
    const snap = await store.load();
    if (adjustmentsDue(snap.vendorOrders, snap.cardCharges, todayISO(now)).length) n += await service.runAdjustments({ who: "MarketBVI · weekly adjustment" });
    return n;
  },

  async recordCheckpoints(entries, actor, scope = {}) {
    const db = await store.load();
    const at = new Date().toISOString();
    let vendorOrders = db.vendorOrders;
    const problems = [...db.problems];
    const eventsByOrder = new Map<string, OrderEvent[]>();
    const push = (orderId: string, text: string) => eventsByOrder.set(orderId, [...(eventsByOrder.get(orderId) ?? []), { at, ...actorFields(actor), text }]);
    let mismatches = 0;
    const departedByOrderProperty = new Map<string, VendorOrder[]>();

    for (const e of entries) {
      const vo = vendorOrders.find((v) => v.id === e.vendorOrderId);
      if (!vo) throw new Error("Order not found");
      if (scope.vendorId && vo.vendorId !== scope.vendorId) throw new Error("Order not found");
      // The driver collected at Spanish Town but the desk hadn't marked the ferry as left: the ferry clearly left,
      // so record it with the drop count (it was on the boat), then the collection.
      // Rehearsal orders (test vendor) can be dropped any time, so a trial runs end to end in one sitting (17/12).
      if (e.stage === "dropped" && !vendors.find((v) => v.id === vo.vendorId)?.test && Date.parse(at) < earliestDrop(vo).getTime())
        throw new Error(`Too early: drops for ${formatDay(vo.shipment.deliveryDate)} are recorded from the day before`);
      // A vendor dropping for a sailing that has already left (trial rehearsal 02/01: Gourmet Foods at 12:10 on
      // the 10:40 → the kitchen was told "at Gun Creek around 11:45"): choose the boat the boxes are on first,
      // unless the vendor says they did go on it and is only recording late.
      if (e.stage === "dropped" && scope.vendorId && vo.shipment.sailing && !e.lateRecord && !vendors.find((v) => v.id === vo.vendorId)?.test
        && Date.parse(at) >= tortolaInstant(vo.shipment.deliveryDate, vo.shipment.sailing).getTime())
        throw new Error(`The ${friendlyTime(vo.shipment.sailing)} has left. Choose the boat the boxes are going on first`);
      let base = vo;
      // Counted when packing (confirmed without a box count, founder 29/12): the drop count is the packed count.
      if (e.stage === "dropped" && vo.boxesPacked == null) {
        if (!Number.isInteger(e.count) || e.count < 1) throw new Error("Count the boxes as you hand them over");
        // Heavy boxes as counted at the drop (fish boxes, very big boxes); not counted = none (QA 29/12: not the estimate).
        base = { ...vo, boxesPacked: e.count, heavyBoxesPacked: Math.min(Math.max(0, Math.round(e.heavy ?? 0)), e.count) };
        push(vo.orderId, `${vendors.find((v) => v.id === vo.vendorId)?.name} packed ${e.count} box${e.count === 1 ? "" : "es"}`);
      }
      if (e.stage === "collected" && nextStage(vo) === "departed") {
        base = recordCheckpoint(vo, { stage: "departed", count: lastCount(vo), at, by: `${actor.who} (ferry arrived)` }).vo;
        push(vo.orderId, `${vendors.find((v) => v.id === vo.vendorId)?.name}: left on Speedy's ${friendlyTime(vo.shipment.sailing ?? "10:40")} sailing (recorded when the driver collected)`);
      }
      const { vo: next, mismatch } = recordCheckpoint(base, { stage: e.stage, count: e.count, at, by: actor.who, receiver: e.receiver?.trim() || undefined, photo: e.photo, tempF: e.tempF });
      vendorOrders = vendorOrders.map((v) => (v.id === next.id ? next : v));
      const vendor = vendors.find((v) => v.id === vo.vendorId)!;
      const property = properties.find((p) => p.id === vo.propertyId)!;
      const label = stageLabel(e.stage, vo.shipment.route);
      const n = `${e.count} box${e.count === 1 ? "" : "es"}`;
      const to = e.receiver?.trim() ? ` to ${e.receiver.trim()}` : "";
      const text: Record<typeof e.stage, string> = {
        dropped: `${vendor.name} dropped ${n} at ${vo.shipment.route === "barge" ? "Trellis Bay" : "Speedy's Road Town"}${to}`,
        departed: `${vendor.name}: ${n} ${vo.shipment.route === "barge" ? "left on the barge" : `left on Speedy's ${friendlyTime(vo.shipment.sailing ?? "10:40")} sailing`}`,
        collected: `${vendor.name}: driver collected ${n} at Spanish Town`,
        handed_over: `${vendor.name}: ${n} handed over at Gun Creek${to}`,
      };
      push(vo.orderId, text[e.stage]);
      if (e.stage === "departed") {
        const k = `${vo.orderId}|${vo.propertyId}`;
        departedByOrderProperty.set(k, [...(departedByOrderProperty.get(k) ?? []), next]);
      }
      if (mismatch) {
        mismatches++;
        const expected = lastCount(vo);
        // "at Speedy's", "on the ferry", "at Spanish Town" (not "at spanish Town", rehearsal 02/01).
        const where = /^At /.test(label) ? `at ${label.slice(3)}` : /^(On|Barge|Delivered|Packed) /.test(label) ? label[0].toLowerCase() + label.slice(1) : `at ${label}`;
        problems.unshift({
          id: `P-${Date.now().toString(36)}-${problems.length}`,
          kind: "count_off", orderId: vo.orderId, vendorOrderId: vo.id, propertyId: vo.propertyId, stage: e.stage,
          expected, got: e.count,
          text: `${vendor.name} → ${property.name}: ${e.count} counted, ${expected} expected ${where} (packed ${packedCount(vo)})`,
          createdAt: at, dueBy: new Date(Date.parse(at) + deliverySettings.problemFixHours * 3600_000).toISOString(), status: "open",
        });
        push(vo.orderId, `Box count off at ${label}: ${e.count} counted, ${expected} expected. The order desk is on it.`);
      }
    }
    // A "no boat" problem is settled once the boxes are handed over at Gun Creek.
    for (const e of entries.filter((x) => x.stage === "handed_over")) {
      const vo = vendorOrders.find((v) => v.id === e.vendorOrderId)!;
      for (let i = 0; i < problems.length; i++) {
        const p = problems[i];
        if (p.kind === "no_boat" && p.status === "open" && p.propertyId === vo.propertyId && db.vendorOrders.some((v) => v.orderId === p.orderId && v.shipment.deliveryDate === vo.shipment.deliveryDate))
          problems[i] = { ...p, status: "sorted", sortedBy: actor.who, sortedAt: at, resolution: "Boxes handed over at Gun Creek" };
      }
    }
    for (const [k, vos] of departedByOrderProperty) {
      const [orderId, propertyId] = k.split("|");
      push(orderId, `ETA sent — ${etaMessage(properties.find((p) => p.id === propertyId)!.name, vos)}`);
    }
    await store.commit(db, {
      ...db,
      vendorOrders,
      problems,
      orders: db.orders.map((o) => (eventsByOrder.has(o.id) ? refreshOrder(o, vendorOrders, eventsByOrder.get(o.id)!) : o)),
    });
    return { mismatches };
  },

  async reportNoBoat(propertyId, deliveryDate, actor) {
    const db = await store.load();
    const at = new Date().toISOString();
    const vos = db.vendorOrders.filter((v) => v.propertyId === propertyId && v.shipment.deliveryDate === deliveryDate && v.shipment.route === "speedys_gun_creek" && v.status !== "removed");
    if (!vos.length) throw new Error("Nothing for this property today");
    // Already reported and still open: tell once, not twice.
    if (db.problems.some((p) => p.kind === "no_boat" && p.propertyId === propertyId && p.status === "open" && vos.some((v) => v.orderId === p.orderId))) return;
    const property = properties.find((p) => p.id === propertyId)!;
    const orderIds = [...new Set(vos.map((v) => v.orderId))];
    const problem: Problem = {
      id: `P-NB-${Date.now().toString(36)}`, kind: "no_boat", orderId: orderIds[0], vendorOrderId: null, propertyId,
      stage: "handed_over", expected: null, got: null,
      text: `No boat from ${property.name} at Gun Creek — call the property. Driver waits ${deliverySettings.gunCreekWaitMinutes} min.`,
      createdAt: at, dueBy: new Date(Date.parse(at) + deliverySettings.gunCreekWaitMinutes * 60_000).toISOString(), status: "open",
    };
    await store.commit(db, {
      ...db,
      problems: [problem, ...db.problems],
      orders: db.orders.map((o) => (orderIds.includes(o.id) ? { ...o, events: [...o.events, { at, ...actorFields(actor), text: "Driver at Gun Creek: no boat yet. The order desk is calling you." }] } : o)),
    });
  },

  async checkIn(propertyId, vendorOrderId, input, actor) {
    const db = await store.load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId && v.propertyId === propertyId);
    if (!vo) throw new Error("Order not found");
    const now = new Date();
    const { at, offline } = checkInTime(vo, input.offlineAt, now);
    const { offlineAt: _sent, ...checked } = input;
    void _sent;
    const next = applyCheckIn(vo, checked, actor.onBehalfOf ? `${actor.who} for ${actor.onBehalfOf}` : actor.who, at);
    const vendor = vendors.find((v) => v.id === vo.vendorId)!;
    const property = properties.find((p) => p.id === propertyId)!;
    const vendorOrders = db.vendorOrders.map((v) => (v.id === next.id ? next : v));
    const newCredits = next.credits.slice(vo.credits.length);
    const events: OrderEvent[] = [
      {
        at, ...actorFields(actor),
        text: `${vendor.name} checked in by ${next.checkIn!.signedBy}: ${input.boxes} box${input.boxes === 1 ? "" : "es"}` +
          (newCredits.length ? `, ${newCredits.length} problem${newCredits.length === 1 ? "" : "s"} — credit requested: ` + newCredits.map((c) => `${reasonLabel[c.reason]} ${c.qty} × ${vo.lines.find((l) => l.id === c.lineId)?.name} (${usd(c.amount)})`).join("; ") : ", all good")+
          (offline ? ` (done at ${formatTime(new Date(at))} with no signal, sent at ${formatTime(now)})` : ""),
      },
    ];
    // The kitchen's check-in is the last count: earlier count problems for this delivery are settled by it
    // (anything missing goes through a credit). A new difference at check-in opens its own problem below.
    const problems = db.problems.map((p) =>
      p.kind === "count_off" && p.status === "open" && p.vendorOrderId === vo.id
        ? { ...p, status: "sorted" as const, sortedBy: actor.who, sortedAt: at, resolution: `Settled at check-in: ${input.boxes} box${input.boxes === 1 ? "" : "es"} received` }
        : p,
    );
    if (input.boxes !== lastCount(vo)) {
      problems.unshift({
        id: `P-CI-${Date.now().toString(36)}`, kind: "count_off", orderId: vo.orderId, vendorOrderId: vo.id, propertyId, stage: "checked_in",
        expected: lastCount(vo), got: input.boxes, text: `${vendor.name} → ${property.name}: ${input.boxes} of ${lastCount(vo)} boxes at check-in (packed ${packedCount(vo)})`,
        createdAt: at, dueBy: new Date(Date.parse(at) + deliverySettings.problemFixHours * 3600_000).toISOString(), status: "open",
      });
      events.push({ at, ...actorFields(actor), text: `Box count off at check-in: ${input.boxes} of ${lastCount(vo)}. The order desk is on it.` });
    }
    await store.commit(db, { ...db, vendorOrders, problems, orders: db.orders.map((o) => (o.id === vo.orderId ? refreshOrder(o, vendorOrders, events) : o)) });
    return next;
  },

  async answerCredit(vendorId, vendorOrderId, creditId, decision, actor, disputeReason) {
    const db = await store.load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId && v.vendorId === vendorId);
    if (!vo) throw new Error("Order not found");
    const at = new Date().toISOString();
    const next = answerCredit(vo, creditId, decision, actor.onBehalfOf ? `${actor.who} for ${actor.onBehalfOf}` : actor.who, at, disputeReason);
    const c = next.credits.find((x) => x.id === creditId)!;
    const line = vo.lines.find((l) => l.id === c.lineId);
    const vendor = vendors.find((v) => v.id === vendorId)!;
    const vendorOrders = db.vendorOrders.map((v) => (v.id === next.id ? next : v));
    const text = `${vendor.name} ${decision === "approved" ? "approved" : "disputed"} the credit for ${line?.name} (${usd(c.amount)})${decision === "disputed" ? `: ${c.disputeReason}` : ""}`;
    await store.commit(db, { ...db, vendorOrders, orders: db.orders.map((o) => (o.id === vo.orderId ? refreshOrder(o, vendorOrders, [{ at, ...actorFields(actor), text }]) : o)) });
  },

  async listProblems() {
    return (await store.load()).problems;
  },

  async sortProblem(problemId, resolution, actor) {
    const db = await store.load();
    const p = db.problems.find((x) => x.id === problemId);
    if (!p) throw new Error("Problem not found");
    if (!resolution.trim()) throw new Error("Say how it was sorted");
    const at = new Date().toISOString();
    await store.commit(db, {
      ...db,
      problems: db.problems.map((x) => (x.id === problemId ? { ...x, status: "sorted", sortedBy: actor.who, sortedAt: at, resolution: resolution.trim() } : x)),
      orders: db.orders.map((o) => (o.id === p.orderId ? { ...o, events: [...o.events, { at, ...actorFields(actor), text: `Sorted out: ${p.text} — ${resolution.trim()}` }] } : o)),
    });
  },

  async logOrderEvent(orderId, text, actor) {
    const db = await store.load();
    const at = new Date().toISOString();
    await store.commit(db, { ...db, orders: db.orders.map((o) => (o.id === orderId ? { ...o, events: [...o.events, { at, ...actorFields(actor), text }] } : o)) });
  },

  async getCard(propertyId) {
    return (await store.load()).cards[propertyId] ?? null;
  },

  async setCard(propertyId, card, actor) {
    // Never a card number: brand + last 4 + the processor's token only (CLAUDE.md).
    if (card && (!/^\d{4}$/.test(card.last4) || /\d{12,}/.test(`${card.token}${card.brand}`))) throw new Error("Only the card's brand and last 4 digits — never the full number");
    const db = await store.load();
    void actor;
    await store.commit(db, { ...db, cards: { ...db.cards, [propertyId]: card } });
  },

  async listCardCharges(propertyId) {
    const all = (await store.load()).cardCharges;
    return propertyId ? all.filter((c) => c.propertyId === propertyId) : all;
  },

  async retryCharge(chargeId, actor) {
    const db = await store.load();
    const c = db.cardCharges.find((x) => x.id === chargeId);
    if (!c) throw new Error("Charge not found");
    if (c.status !== "failed") throw new Error("Only failed charges can be retried");
    const at = new Date().toISOString();
    const next = attemptCharge(db, c, at);
    await store.commit(db, {
      ...db,
      cardCharges: db.cardCharges.map((x) => (x.id === chargeId ? next : x)),
      orders: db.orders.map((o) => (o.id === c.orderId ? { ...o, events: [...o.events, { at, ...actorFields(actor), text: `Retry: ${chargeText(next)}` }] } : o)),
    });
    return next;
  },

  async markChargesPaid(chargeIds, ref, actor) {
    const reference = ref.trim();
    if (!reference) throw new Error("Type the bank transfer reference");
    const db = await store.load();
    const picked = db.cardCharges.filter((c) => chargeIds.includes(c.id));
    if (!picked.length) throw new Error("Pick the charges this transfer pays");
    const notOwed = picked.find((c) => c.status !== "owed");
    if (notOwed) throw new Error(`${notOwed.orderId ?? notOwed.id} isn't waiting for a bank transfer`);
    if (new Set(picked.map((c) => c.propertyId)).size > 1) throw new Error("One transfer pays one kitchen's charges");
    const at = new Date().toISOString();
    const who = actorFields(actor).who;
    const total = picked.reduce((n, c) => n + c.amount, 0);
    const text = `Bank transfer ${reference} received: ${usd(total)} for ${picked.length} MarketBVI charge${picked.length === 1 ? "" : "s"}`;
    const orderIds = new Set(picked.map((c) => c.orderId).filter(Boolean));
    await store.commit(db, {
      ...db,
      cardCharges: db.cardCharges.map((c) => (chargeIds.includes(c.id) ? { ...c, status: "paid" as const, paidAt: at, paidRef: reference, paidBy: who } : c)),
      orders: db.orders.map((o) => (orderIds.has(o.id) ? { ...o, events: [...o.events, { at, ...actorFields(actor), text }] } : o)),
    });
    return picked.length;
  },

  async runAdjustments(actor, force = false) {
    const db0 = await store.load();
    let db = db0;
    const at = new Date().toISOString();
    const drafts = adjustmentsDue(db.vendorOrders, db.cardCharges, todayISO(new Date()), force);
    for (const d of drafts) {
      const ch = attemptCharge(db, { id: `ADJ-${d.propertyId}-${d.weekOf}-${db.cardCharges.length}`, propertyId: d.propertyId, kind: "adjustment", weekOf: d.weekOf, covers: d.covers, service: d.service, gunCreek: 0, freight: 0, cardFee: d.cardFee, amount: d.amount, status: "pending", attempts: 0, lastAttemptAt: at }, at);
      const text =
        ch.status === "owed"
          ? `Weekly adjustment (week of ${formatDay(d.weekOf)}): ${d.amount < 0 ? `${usd(-d.amount)} credited to` : `${usd(d.amount)} added to`} your MarketBVI account (bank transfer) — service charge recalculated on what was delivered after credits`
          : `Weekly adjustment (week of ${formatDay(d.weekOf)}): ${d.amount < 0 ? `${usd(-d.amount)} refunded to` : `${usd(d.amount)} charged to`} ${ch.card} — service charge recalculated on what was delivered after credits`;
      const orderIds = d.covers.map((c) => c.orderId);
      db = {
        ...db,
        cardCharges: [ch, ...db.cardCharges],
        orders: db.orders.map((o) => (orderIds.includes(o.id) ? { ...o, events: [...o.events, { at, ...actorFields(actor), text }] } : o)),
      };
    }
    if (drafts.length) await store.commit(db0, db);
    return drafts.length;
  },

  async decideCredit(vendorOrderId, creditId, decision, actor) {
    const db = await store.load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId);
    if (!vo) throw new Error("Order not found");
    const c = vo.credits.find((x) => x.id === creditId);
    if (!c) throw new Error("Credit not found");
    if (c.status === "approved" || c.status === "rejected") throw new Error("Already decided");
    const at = new Date().toISOString();
    const next = { ...vo, credits: vo.credits.map((x) => (x.id === creditId ? { ...x, status: decision, decidedAt: at, decidedBy: actor.who } : x)) };
    const vendorOrders = db.vendorOrders.map((v) => (v.id === vo.id ? next : v));
    const line = vo.lines.find((l) => l.id === c.lineId);
    const text = `Order desk decided the credit for ${line?.name} (${usd(c.amount)}): ${decision === "approved" ? "credit approved" : "no credit — the vendor is paid in full"}`;
    await store.commit(db, { ...db, vendorOrders, orders: db.orders.map((o) => (o.id === vo.orderId ? refreshOrder(o, vendorOrders, [{ at, ...actorFields(actor), text }]) : o)) });
  },

  async listPaymentRuns(propertyId) {
    const all = (await store.load()).payRuns;
    return propertyId ? all.filter((r) => r.propertyId === propertyId) : all;
  },

  async listPaymentRunsForVendor(vendorId) {
    return (await store.load())
      .payRuns.filter((r) => r.lines.some((l) => l.vendorId === vendorId))
      .map((r) => ({ ...r, lines: r.lines.filter((l) => l.vendorId === vendorId), total: r.lines.find((l) => l.vendorId === vendorId)!.total }));
  },

  async approvePaymentRun(propertyId, month, actor) {
    const db = await store.load();
    const property = properties.find((p) => p.id === propertyId);
    if (!property) throw new Error("Property not found");
    const preview = previewDateFor(property, month);
    if (!property.test && todayISO() < preview) throw new Error(`${monthLabel(month)} can be approved from ${formatDay(preview)}, when its deliveries and credits are final`);
    const at = new Date().toISOString();
    const run = buildPaymentRun(property, month, vendors, db.vendorOrders, db.payRuns.filter((r) => r.propertyId === propertyId), actor.who, at);
    // Never a bank-file line with no bank: the order desk adds the vendor's bank first (Kitchens and vendors).
    const noBank = run.lines.filter((l) => l.total > 0).map((l) => vendors.find((v) => v.id === l.vendorId)).filter((v) => paySettings.bankDetailsRequired && v && (!v.bankName || !v.accountMasked));
    if (noBank.length) throw new Error(`${noBank.map((v) => v!.name).join(", ")} ${noBank.length === 1 ? "has" : "have"} no bank details yet. MarketBVI adds them, then you can approve.`);
    const orderIds = new Set(run.lines.flatMap((l) => l.invoices.map((i) => db.vendorOrders.find((v) => v.id === i.vendorOrderId)?.orderId)));
    await store.commit(db, {
      ...db,
      payRuns: [run, ...db.payRuns],
      orders: db.orders.map((o) => (orderIds.has(o.id) ? { ...o, events: [...o.events, { at, ...actorFields(actor), text: `${monthLabel(month)} statement approved — ${usd(run.total)} to ${run.lines.length} vendor${run.lines.length === 1 ? "" : "s"} on ${formatDay(run.payDate)}` }] } : o)),
    });
    return run;
  },

  async markRunSent(propertyId, runId, actor) {
    const db = await store.load();
    const run = db.payRuns.find((r) => r.id === runId && r.propertyId === propertyId);
    if (!run) throw new Error("Payment run not found");
    if (run.sentAt) throw new Error("Already sent");
    await store.commit(db, { ...db, payRuns: db.payRuns.map((r) => (r.id === runId ? { ...r, sentAt: new Date().toISOString(), sentBy: actor.who } : r)) });
  },

  async markReceived(vendorId, runId, actor) {
    const db = await store.load();
    const run = db.payRuns.find((r) => r.id === runId);
    const line = run?.lines.find((l) => l.vendorId === vendorId);
    if (!run || !line) throw new Error("Payment not found");
    if (!run.sentAt) throw new Error("The kitchen hasn't paid this yet");
    if (line.receivedAt) throw new Error("Already marked received");
    const at = new Date().toISOString();
    await store.commit(db, { ...db, payRuns: db.payRuns.map((r) => (r.id === runId ? { ...r, lines: r.lines.map((l) => (l.vendorId === vendorId ? { ...l, receivedAt: at, receivedBy: actor.who } : l)) } : r)) });
  },

  async listAllOrders() {
    return (await store.load()).orders;
  },

  async listAllVendorOrders() {
    return (await store.load()).vendorOrders;
  },

  async remindBuyer(orderId, actor) {
    const db = await store.load();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    const property = properties.find((p) => p.id === order.propertyId)!;
    const at = new Date().toISOString();
    await store.commit(db, { ...db, orders: db.orders.map((o) => (o.id === orderId ? { ...o, events: [...o.events, { at, who: actor.who, text: `Reminder sent to ${property.name} to answer changes` }] } : o)) });
  },

  async chooseLaterSailing(vendorId, vendorOrderId, to, actor) {
    const db = await store.load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId && v.vendorId === vendorId);
    if (!vo) throw new Error("Order not found");
    if (!(vendorLaterSailings as readonly string[]).includes(to)) throw new Error("Pick 1:30 pm or 4:30 pm");
    const b = plannedSailings[to];
    if (vo.shipment.deliveryDate !== todayISO()) throw new Error("A later sailing can only be chosen on the delivery day");
    if (vo.checkpoints.some((c) => c.stage === "dropped")) throw new Error("Already dropped");
    // Open until the boat leaves, not only until the drop time (30/12: Chris was at Speedy's at 1:29 for the 1:30
    // and Speedy's took the boxes, but the app no longer offered it).
    if (new Date() >= tortolaInstant(vo.shipment.deliveryDate, b.sails)) throw new Error(`Too late: the ${friendlyTime(b.sails)} has left`);
    // Not `this`: the server calls each method unbound (handler.ts), so `this` is undefined there.
    return service.moveShipment(vendorOrderId, { kind: "sailing", to }, actor);
  },

  async moveShipment(vendorOrderId, move, actor) {
    const db = await store.load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId);
    if (!vo) throw new Error("Order not found");
    const property = properties.find((p) => p.id === vo.propertyId)!;
    const vendor = vendors.find((v) => v.id === vo.vendorId)!;
    const { shipment, text } = planMove(vo, move, property, vendor.name);
    const at = new Date().toISOString();
    const moved: VendorOrder = { ...vo, shipment };
    const vendorOrders = db.vendorOrders.map((v) => (v.id === vo.id ? moved : v));

    // Money: the goods and service are never charged twice. If the old day was already charged, the new day
    // is marked as covered by it (the old charge moves with it when nothing else is left on that day);
    // the weekly adjustment then settles the service charge on what was actually delivered.
    // Transport for the extra run (founder 13/12): a move is made by MarketBVI, so the kitchen is never charged for it.
    // MarketBVI covers the run; when a vendor caused it, the founder decides afterwards whether that vendor pays.
    // The cost is written in the order's history so it can be reviewed.
    const cardCharges0 = db.cardCharges;
    let cardCharges = cardCharges0;
    const tripOf = (s: VendorOrder["shipment"]) => `${s.deliveryDate}|${s.sailing ?? ""}`;
    const onTrip = (trip: string) =>
      vendorOrders.filter((v) => v.id !== vo.id && v.propertyId === vo.propertyId && v.status !== "removed" && v.shipment.route === "speedys_gun_creek" && tripOf(v.shipment) === trip);
    // Recorded whenever the move makes an extra run (not only once charged), so the founder sees the cost.
    const extraRun =
      shipment.route === "speedys_gun_creek" && tripOf(shipment) !== tripOf(vo.shipment) && onTrip(tripOf(vo.shipment)).length > 0;
    let transportEvent: string | null = null;
    if (extraRun) {
      const boxes = vo.boxesPacked ?? vo.shipment.estBoxes;
      const before = onTrip(tripOf(shipment)).reduce((n, v) => n + (v.boxesPacked ?? v.shipment.estBoxes), 0);
      const fee = gunCreekShare(boxes, before);
      if (fee > 0) transportEvent = `Extra run to Gun Creek for ${vendor.name}: ${usd(fee)}, covered by MarketBVI (not charged to the kitchen)`;
    }
    const oldDay = vo.shipment.deliveryDate;
    const newDay = shipment.deliveryDate;
    if (oldDay !== newDay) {
      const isOrderCharge = (c: CardCharge, d: string) => c.kind === "order" && c.orderId === vo.orderId && c.deliveryDate === d;
      const oldCharge = cardCharges.find((c) => isOrderCharge(c, oldDay) && settled(c));
      const oldDayLeft = vendorOrders.some((v) => v.orderId === vo.orderId && v.status !== "removed" && v.shipment.deliveryDate === oldDay);
      if (oldCharge && !oldDayLeft) {
        cardCharges = cardCharges.map((c) => (c.id === oldCharge.id ? { ...c, deliveryDate: newDay } : c));
      } else if (oldCharge && !cardCharges.some((c) => isOrderCharge(c, newDay))) {
        cardCharges = [
          { id: `CC-${vo.orderId}-${newDay}`, propertyId: vo.propertyId, kind: "order", orderId: vo.orderId, deliveryDate: newDay, service: 0, gunCreek: 0, freight: 0, cardFee: 0, amount: 0, status: oldCharge.status === "owed" || oldCharge.status === "paid" ? "owed" : "charged", attempts: 0, lastAttemptAt: at, card: oldCharge.card, processorRef: `moved-from-${oldDay}` },
          ...cardCharges,
        ];
      }
    }
    const order = db.orders.find((o) => o.id === vo.orderId)!;
    const events = [{ at, ...actorFields(actor), text }, ...(transportEvent ? [{ at, who: CHARGES_WHO, text: transportEvent }] : [])];
    const orders = db.orders.map((o) => (o.id === order.id ? refreshOrder(o, vendorOrders, events) : o));
    await store.commit(db, { ...db, vendorOrders, orders, cardCharges });
    return moved;
  },

  async remindVendor(vendorOrderId, actor) {
    const db = await store.load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId);
    if (!vo) throw new Error("Order not found");
    const vendor = vendors.find((v) => v.id === vo.vendorId)!;
    const now = new Date().toISOString();
    await store.commit(db, {
      ...db,
      vendorOrders: db.vendorOrders.map((v) => (v.id === vendorOrderId ? { ...v, reminders: v.reminders + 1 } : v)),
      orders: db.orders.map((o) => (o.id === vo.orderId ? { ...o, events: [...o.events, { at: now, who: actor.who, text: `Reminder sent to ${vendor.name} to confirm` }] } : o)),
    });
  },

};

return service;
}
