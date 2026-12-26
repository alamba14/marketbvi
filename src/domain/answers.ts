// Flow 3: the chef answers every change on the order day — by 3 pm.
// Unanswered at 3 pm, the no-answer rule ("the 3 pm rule") decides: send what's available,
// decline swaps and price rises, accept a new day. Pure rules — no I/O.
import { friendlyTime, tortolaInstant, orderDay } from "./dates";
import { cents } from "./money";
import { planOrder } from "./planner";
import { answerSettings, plannerSettings } from "./settings";
import type { AnswerChoice, DayAnswer, LineAnswer, LineChange, OrderLine, Product, Property, Vendor, VendorOrder } from "./types";

export interface Choice {
  choice: AnswerChoice;
  label: string;
}

/** The answers offered for each kind of change (developer brief E3-8). Short or out: just "That's fine" while
 *  finding it at another vendor is off (answerSettings). */
export function choicesFor(change: LineChange, s = answerSettings): Choice[] {
  switch (change.kind) {
    case "short":
    case "out":
      return s.findElsewhere
        ? [{ choice: "find_elsewhere", label: "Find elsewhere" }, { choice: "fine", label: "That's fine" }]
        : [{ choice: "fine", label: "That's fine" }];
    case "swap":
      return [{ choice: "accept", label: "Accept swap" }, { choice: "decline", label: "Decline" }];
    case "price":
      return [{ choice: "accept", label: "Accept price" }, { choice: "dont_send", label: "Don't send it" }];
  }
}

export const dayChoices = [
  { choice: "accept", label: "Accept new day" },
  { choice: "remove", label: "Remove vendor" },
] as const;

/** The no-answer rule's name in words: "3 pm rule" (follows the setting). */
export const ruleName = (s = plannerSettings) => `${friendlyTime(s.changesAnswerBy)} rule`;

/** What the no-answer rule picks for a line. */
export function nineThirtyChoice(line: OrderLine): AnswerChoice | null {
  const c = line.change;
  if (!c) return null;
  if (c.kind === "short" || c.kind === "out") return "fine";
  if (c.kind === "swap") return "decline";
  return c.newPrice > line.price ? "dont_send" : "accept"; // price drops are accepted
}

/** The 3 pm answer deadline for a vendor order: on the order day of its ORIGINAL delivery day. */
export function answerDeadline(vo: VendorOrder, s = plannerSettings): Date {
  const usual = tortolaInstant(orderDay(vo.shipment.deliveryDate), s.changesAnswerBy);
  // Confirmed late: the kitchen still gets time to see and answer the changes before the no-answer rule applies.
  const late = vo.confirmedAt ? new Date(Date.parse(vo.confirmedAt) + s.lateChangesAnswerMinutes * 60_000) : null;
  return late && late > usual ? late : usual;
}

/** Changes still waiting for the chef. */
export function pendingCount(vo: VendorOrder): number {
  if (vo.status === "sent" || vo.status === "removed") return 0;
  return vo.lines.filter((l) => l.change && !l.answer).length + (vo.newDayOffer && !vo.newDayAnswer ? 1 : 0);
}

export function orderPendingCount(vos: VendorOrder[]): number {
  return vos.reduce((n, v) => n + pendingCount(v), 0);
}

export function answerLine(vo: VendorOrder, lineId: string, answer: LineAnswer): VendorOrder {
  const line = vo.lines.find((l) => l.id === lineId);
  if (!line) throw new Error("Line not found");
  if (!line.change) throw new Error("Nothing to answer on this line");
  if (line.answer) throw new Error("Already answered");
  const allowed = choicesFor(line.change).map((c) => c.choice);
  if (!allowed.includes(answer.choice)) throw new Error("That answer doesn't fit this change");
  return { ...vo, lines: vo.lines.map((l) => (l.id === lineId ? { ...l, answer } : l)) };
}

export function answerDay(vo: VendorOrder, a: Omit<DayAnswer, "from">): VendorOrder {
  const answer: DayAnswer = { ...a, from: vo.shipment.deliveryDate };
  if (!vo.newDayOffer) throw new Error("No new day was offered");
  if (vo.newDayAnswer) throw new Error("Already answered");
  if (answer.choice === "remove") return { ...vo, newDayAnswer: answer, status: "removed" };
  return { ...vo, newDayAnswer: answer, shipment: { ...vo.shipment, deliveryDate: vo.newDayOffer } };
}

/** Answer everything still pending with the no-answer rule. */
export function applyNineThirtyRule(vo: VendorOrder, by: string, at: string): VendorOrder {
  let next = vo;
  for (const l of vo.lines) {
    const choice = nineThirtyChoice(l);
    if (choice && !l.answer) next = answerLine(next, l.id, { choice, by, at, auto: true });
  }
  if (next.newDayOffer && !next.newDayAnswer) next = answerDay(next, { choice: "accept", by, at, auto: true });
  return next;
}

/** True when the no-answer rule should run on this vendor order. */
export function nineThirtyDue(vo: VendorOrder, now: Date): boolean {
  return pendingCount(vo) > 0 && now >= answerDeadline(vo);
}

/** Quantity and price that will actually be sent for a line, after answers. Pending = as the vendor proposed. */
export function lineToSend(l: OrderLine): { qty: number; price: number; name: string; unit: string } {
  if (l.qtyConfirmed === null) return { qty: l.qtyOrdered, price: l.price, name: l.name, unit: l.unit };
  const c = l.change;
  if (c?.kind === "swap") {
    if (l.answer?.choice === "decline") return { qty: 0, price: l.price, name: l.name, unit: l.unit };
    return { qty: c.qty, price: c.price, name: c.name, unit: c.unit };
  }
  if (c?.kind === "price") {
    if (l.answer?.choice === "dont_send") return { qty: 0, price: l.price, name: l.name, unit: l.unit };
    return { qty: l.qtyConfirmed, price: c.newPrice, name: l.name, unit: l.unit };
  }
  return { qty: l.qtyConfirmed, price: l.price, name: l.name, unit: l.unit };
}

/** All answered and nothing left to send (QA 25/12: the chef declined every line): the vendor sends no box and
 *  the kitchen pays no freight, so this vendor's part of the order is removed. */
export function nothingToSend(vo: VendorOrder): boolean {
  if (vo.status === "sent" || vo.status === "removed" || pendingCount(vo) > 0) return false;
  return vo.lines.every((l) => lineToSend(l).qty <= 0);
}

/** Goods value after answers (removed vendors = 0). */
export function finalGoods(vo: VendorOrder): number {
  if (vo.status === "removed") return 0;
  return cents(vo.lines.reduce((n, l) => {
    const s = lineToSend(l);
    return n + s.qty * s.price;
  }, 0));
}

/** Plain English for the thread and the vendor. */
export function describeAnswer(l: OrderLine): string | null {
  const a = l.answer;
  if (!a) return null;
  const who = a.auto ? ruleName() : a.by;
  const what: Record<AnswerChoice, string> = {
    fine: "that's fine",
    find_elsewhere: a.elsewhere ? `found elsewhere: ${a.elsewhere.qty} ${a.elsewhere.unit} ${a.elsewhere.name}` : "find elsewhere",
    accept: l.change?.kind === "swap" ? "swap accepted" : "price accepted",
    decline: "swap declined",
    dont_send: "don't send it",
  };
  return `${who}: ${what[a.choice]}`;
}

export function describeDayAnswer(vo: VendorOrder): string | null {
  const a = vo.newDayAnswer;
  if (!a) return null;
  return `${a.auto ? ruleName() : a.by}: ${a.choice === "accept" ? "new day accepted" : "vendor removed"}`;
}

/** How much is missing on a short / out line. */
export function missingQty(l: OrderLine): number {
  if (!l.change || (l.change.kind !== "short" && l.change.kind !== "out")) return 0;
  return Math.max(0, l.qtyOrdered - (l.qtyConfirmed ?? 0));
}

export interface ElsewhereOption {
  product: Product;
  vendor: Vendor;
  /** Suggested quantity: the missing quantity when units match, else 1 (the chef adjusts). */
  qty: number;
  sameUnit: boolean;
}

/**
 * Same or similar products from OTHER vendors that can still arrive on the same day.
 * Ranked: shares a name word, then same category; available only.
 */
export function elsewhereOptions(
  line: OrderLine, vo: VendorOrder, property: Property, vendors: Vendor[], products: Product[], limit = 4,
): ElsewhereOption[] {
  const original = products.find((p) => p.id === line.productId);
  if (!original) return [];
  const qty = missingQty(line);
  if (!qty) return [];
  const words = new Set(original.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3));
  const score = (p: Product) => p.name.toLowerCase().split(/[^a-z]+/).filter((w) => words.has(w)).length * 10 + (p.category === original.category ? 1 : 0);
  return products
    .filter((p) => p.vendorId !== vo.vendorId && p.availability !== "out" && score(p) > 0)
    .sort((a, b) => score(b) - score(a) || a.price - b.price)
    .filter((p) => {
      const plan = planOrder({ property, vendors, products, lines: [{ productId: p.id, qty }], requestedDate: vo.shipment.deliveryDate });
      const sh = plan.shipments[0];
      return sh && !sh.excluded && sh.deliveryDate === vo.shipment.deliveryDate;
    })
    .slice(0, limit)
    .map((p) => {
      const sameUnit = p.unit === line.unit;
      return { product: p, vendor: vendors.find((v) => v.id === p.vendorId)!, qty: sameUnit ? qty : 1, sameUnit };
    });
}

export type AnswerUrgency = "waiting" | "call" | "rule";

/** Order desk view: before 9 pm waiting, 9–9:30 call the chef, after 9:30 the rule applies. */
export function answerUrgency(vo: VendorOrder, now: Date, s = plannerSettings): AnswerUrgency {
  const day = orderDay(vo.shipment.deliveryDate);
  if (now < tortolaInstant(day, s.chefCallAt)) return "waiting";
  if (now < tortolaInstant(day, s.changesAnswerBy)) return "call";
  return "rule";
}

/** The other vendor's order on this order and day, if the kitchen already buys from it. */
export function sameDayVendorOrder(vos: VendorOrder[], orderId: string, vendorId: string, deliveryDate: string): VendorOrder | undefined {
  return vos.find((v) => v.orderId === orderId && v.vendorId === vendorId && v.shipment.deliveryDate === deliveryDate && v.status !== "removed");
}

/**
 * A find-elsewhere top-up must meet the other vendor's minimum, counting what the kitchen
 * already has with that vendor on the same order and day. Returns the amount still missing (0 = OK).
 */
export function elsewhereMinimumShortfall(vendor: Vendor, product: Product, qty: number, existing?: VendorOrder): number {
  if (vendor.minimumOrder <= 0) return 0;
  const total = cents((existing ? finalGoods(existing) : 0) + product.price * qty);
  return total >= vendor.minimumOrder ? 0 : cents(vendor.minimumOrder - total);
}
