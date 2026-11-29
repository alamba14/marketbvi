// Dummy-data implementation of MarketRepo. Orders live in the browser's
// localStorage so the buyer and vendor screens share them in one demo.
import { minimumShortfalls, orderCutoff, planOrder, vendorConfirmBy } from "@/domain/planner";
import { usd } from "@/domain/money";
import { applyConfirmation, changeCount, chargesForVendorOrders, describeChange } from "@/domain/confirm";
import { answerDay, answerLine, applyNineThirtyRule, describeAnswer, describeDayAnswer, elsewhereMinimumShortfall, missingQty, nineThirtyDue, sameDayVendorOrder } from "@/domain/answers";
import type { OrderEvent, Problem } from "@/domain/types";
import { answerCredit, applyCheckIn, autoAcceptDue, autoAcceptInput, etaMessage, lastCount, packedCount, recordCheckpoint, reasonLabel, stageLabel } from "@/domain/delivery";
import { deliverySettings } from "@/domain/settings";
import { formatDay } from "@/domain/dates";
import type { Order, OrderLine, VendorOrder } from "@/domain/types";
import type { MarketRepo } from "../repo";
import { products, properties, vendors } from "./seed";

const KEY = "mbvi-dev-v4"; // bump when the stored shape changes

interface DB {
  nextOrderNo: number;
  orders: Order[];
  vendorOrders: VendorOrder[];
  problems: Problem[];
}

const empty = (): DB => ({ nextOrderNo: 3001, orders: [], vendorOrders: [], problems: [] });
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

function orderStatus(live: VendorOrder[]): Order["status"] {
  if (live.length === 0) return "ordered";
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
      estimatedCharges: plan.charges,
      events: [
        { at: now, who: placedBy, text: `Order sent to ${vendorOrders.length} vendor${vendorOrders.length === 1 ? "" : "s"}` },
        ...shipments.filter((s) => s.note).map((s) => ({ at: now, who: "MarketBVI planner", text: s.note! })),
      ],
    };

    save({ ...db, nextOrderNo: db.nextOrderNo + 1, orders: [order, ...db.orders], vendorOrders: [...vendorOrders, ...db.vendorOrders] });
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
    // 48 h rule: deliveries not checked in are accepted as delivered.
    for (const vo of load().vendorOrders.filter((v) => autoAcceptDue(v, now))) {
      await mockRepo.checkIn(vo.propertyId, vo.id, autoAcceptInput(vo), { who: "MarketBVI · 48 h rule" });
      n++;
    }
    return n;
  },

  async recordCheckpoints(entries, actor, scope = {}) {
    const db = load();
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
      const { vo: next, mismatch } = recordCheckpoint(vo, { stage: e.stage, count: e.count, at, by: actor.who, receiver: e.receiver?.trim() || undefined, photo: e.photo, tempF: e.tempF });
      vendorOrders = vendorOrders.map((v) => (v.id === next.id ? next : v));
      const vendor = vendors.find((v) => v.id === vo.vendorId)!;
      const property = properties.find((p) => p.id === vo.propertyId)!;
      const label = stageLabel(e.stage, vo.shipment.route);
      const n = `${e.count} box${e.count === 1 ? "" : "es"}`;
      const to = e.receiver?.trim() ? ` to ${e.receiver.trim()}` : "";
      const text: Record<typeof e.stage, string> = {
        dropped: `${vendor.name} dropped ${n} at ${vo.shipment.route === "barge" ? "Trellis Bay" : "Speedy's Road Town"}${to}`,
        departed: `${vendor.name}: ${n} ${vo.shipment.route === "barge" ? "left on the barge" : `left on Speedy's ${vo.shipment.sailing} sailing`}`,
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
        problems.unshift({
          id: `P-${Date.now().toString(36)}-${problems.length}`,
          kind: "count_off", orderId: vo.orderId, vendorOrderId: vo.id, propertyId: vo.propertyId, stage: e.stage,
          expected, got: e.count,
          text: `${vendor.name} → ${property.name}: ${e.count} of ${expected} boxes at "${label}" (packed ${packedCount(vo)})`,
          createdAt: at, dueBy: new Date(Date.parse(at) + deliverySettings.problemFixHours * 3600_000).toISOString(), status: "open",
        });
        push(vo.orderId, `Box count off at ${label}: ${e.count} of ${expected}. The order desk is on it.`);
      }
    }
    for (const [k, vos] of departedByOrderProperty) {
      const [orderId, propertyId] = k.split("|");
      push(orderId, `ETA sent — ${etaMessage(properties.find((p) => p.id === propertyId)!.name, vos)}`);
    }
    save({
      ...db,
      vendorOrders,
      problems,
      orders: db.orders.map((o) => (eventsByOrder.has(o.id) ? refreshOrder(o, vendorOrders, eventsByOrder.get(o.id)!) : o)),
    });
    return { mismatches };
  },

  async reportNoBoat(propertyId, deliveryDate, actor) {
    const db = load();
    const at = new Date().toISOString();
    const vos = db.vendorOrders.filter((v) => v.propertyId === propertyId && v.shipment.deliveryDate === deliveryDate && v.shipment.route === "speedys_gun_creek" && v.status !== "removed");
    if (!vos.length) throw new Error("Nothing for this property today");
    const property = properties.find((p) => p.id === propertyId)!;
    const orderIds = [...new Set(vos.map((v) => v.orderId))];
    const problem: Problem = {
      id: `P-NB-${Date.now().toString(36)}`, kind: "no_boat", orderId: orderIds[0], vendorOrderId: null, propertyId,
      stage: "handed_over", expected: null, got: null,
      text: `No boat from ${property.name} at Gun Creek — call the property. Driver waits ${deliverySettings.gunCreekWaitMinutes} min.`,
      createdAt: at, dueBy: new Date(Date.parse(at) + deliverySettings.gunCreekWaitMinutes * 60_000).toISOString(), status: "open",
    };
    save({
      ...db,
      problems: [problem, ...db.problems],
      orders: db.orders.map((o) => (orderIds.includes(o.id) ? { ...o, events: [...o.events, { at, ...actorFields(actor), text: "Driver at Gun Creek: no boat yet. The order desk is calling you." }] } : o)),
    });
  },

  async checkIn(propertyId, vendorOrderId, input, actor) {
    const db = load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId && v.propertyId === propertyId);
    if (!vo) throw new Error("Order not found");
    const at = new Date().toISOString();
    const next = applyCheckIn(vo, input, actor.onBehalfOf ? `${actor.who} for ${actor.onBehalfOf}` : actor.who, at);
    const vendor = vendors.find((v) => v.id === vo.vendorId)!;
    const property = properties.find((p) => p.id === propertyId)!;
    const vendorOrders = db.vendorOrders.map((v) => (v.id === next.id ? next : v));
    const newCredits = next.credits.slice(vo.credits.length);
    const events: OrderEvent[] = [
      {
        at, ...actorFields(actor),
        text: `${vendor.name} checked in by ${next.checkIn!.signedBy}: ${input.boxes} box${input.boxes === 1 ? "" : "es"}` +
          (newCredits.length ? `, ${newCredits.length} problem${newCredits.length === 1 ? "" : "s"} — credit requested: ` + newCredits.map((c) => `${reasonLabel[c.reason]} ${c.qty} × ${vo.lines.find((l) => l.id === c.lineId)?.name} (${usd(c.amount)})`).join("; ") : ", all good"),
      },
    ];
    const problems = [...db.problems];
    if (input.boxes !== lastCount(vo)) {
      problems.unshift({
        id: `P-CI-${Date.now().toString(36)}`, kind: "count_off", orderId: vo.orderId, vendorOrderId: vo.id, propertyId, stage: "checked_in",
        expected: lastCount(vo), got: input.boxes, text: `${vendor.name} → ${property.name}: ${input.boxes} of ${lastCount(vo)} boxes at check-in (packed ${packedCount(vo)})`,
        createdAt: at, dueBy: new Date(Date.parse(at) + deliverySettings.problemFixHours * 3600_000).toISOString(), status: "open",
      });
      events.push({ at, ...actorFields(actor), text: `Box count off at check-in: ${input.boxes} of ${lastCount(vo)}. The order desk is on it.` });
    }
    save({ ...db, vendorOrders, problems, orders: db.orders.map((o) => (o.id === vo.orderId ? refreshOrder(o, vendorOrders, events) : o)) });
    return next;
  },

  async answerCredit(vendorId, vendorOrderId, creditId, decision, actor, disputeReason) {
    const db = load();
    const vo = db.vendorOrders.find((v) => v.id === vendorOrderId && v.vendorId === vendorId);
    if (!vo) throw new Error("Order not found");
    const at = new Date().toISOString();
    const next = answerCredit(vo, creditId, decision, actor.onBehalfOf ? `${actor.who} for ${actor.onBehalfOf}` : actor.who, at, disputeReason);
    const c = next.credits.find((x) => x.id === creditId)!;
    const line = vo.lines.find((l) => l.id === c.lineId);
    const vendor = vendors.find((v) => v.id === vendorId)!;
    const vendorOrders = db.vendorOrders.map((v) => (v.id === next.id ? next : v));
    const text = `${vendor.name} ${decision === "approved" ? "approved" : "disputed"} the credit for ${line?.name} (${usd(c.amount)})${decision === "disputed" ? `: ${c.disputeReason}` : ""}`;
    save({ ...db, vendorOrders, orders: db.orders.map((o) => (o.id === vo.orderId ? refreshOrder(o, vendorOrders, [{ at, ...actorFields(actor), text }]) : o)) });
  },

  async listProblems() {
    return load().problems;
  },

  async sortProblem(problemId, resolution, actor) {
    const db = load();
    const p = db.problems.find((x) => x.id === problemId);
    if (!p) throw new Error("Problem not found");
    if (!resolution.trim()) throw new Error("Say how it was sorted");
    const at = new Date().toISOString();
    save({
      ...db,
      problems: db.problems.map((x) => (x.id === problemId ? { ...x, status: "sorted", sortedBy: actor.who, sortedAt: at, resolution: resolution.trim() } : x)),
      orders: db.orders.map((o) => (o.id === p.orderId ? { ...o, events: [...o.events, { at, ...actorFields(actor), text: `Sorted out: ${p.text} — ${resolution.trim()}` }] } : o)),
    });
  },

  async logOrderEvent(orderId, text, actor) {
    const db = load();
    const at = new Date().toISOString();
    save({ ...db, orders: db.orders.map((o) => (o.id === orderId ? { ...o, events: [...o.events, { at, ...actorFields(actor), text }] } : o)) });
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
