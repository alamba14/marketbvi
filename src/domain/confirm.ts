// Flow 2: the vendor packs and confirms. Pure rules — no I/O.
// The vendor sees every line before confirming and can short, mark out,
// swap, change a price or offer another day. Every change is shown to the
// buyer at once and answered in flow 3 (by 3 pm, or the no-answer rule).
import { qtyUnit } from "./words";
import { addDays, formatDay, marketClosedOn, tortolaInstant, weekdayOf, orderDay } from "./dates";
import { confirmSettings, plannerSettings } from "./settings";
import { finalGoods } from "./answers";
import { cents, computeCharges, usd } from "./money";
import type { DayCharges, LineChange, OrderLine, Product, Vendor, VendorOrder } from "./types";

/** Which lines are sold by weight (the vendor enters the real weight). */
/** "3 boxes", "1 case", "2.5 lb". */
const unitsWord = (unit: string, n: number) => (n === 1 || /^(lb|kg|oz|g|ml|l|each|dozen)$/i.test(unit) || /s$/.test(unit) ? unit : /(ch|sh|x)$/.test(unit) ? `${unit}es` : `${unit}s`);

export const weighedLines = (products: Product[] = []) => (line: OrderLine) => !!products.find((p) => p.id === line.productId)?.catchWeight;
type Weighed = (line: OrderLine) => boolean;
const none: Weighed = () => false;

/** Highest real weight a vendor can enter without it becoming a change (ordered + 20%). */
export const maxWeight = (line: OrderLine, s = confirmSettings) => Math.round(line.qtyOrdered * (1 + s.catchWeightTolerance) * 100) / 100;

export interface LineConfirmation {
  qtyConfirmed: number;
  change: LineChange | null;
}

export interface ConfirmInput {
  lines: Record<string, LineConfirmation>;
  /** null = "I'll count when I pack" (founder 29/12): the count at the drop becomes the packed count. */
  boxesPacked: number | null;
  heavyBoxesPacked: number | null;
  newDayOffer: string | null;
  vendorNote: string;
  /** Optional photo of the packed boxes (JPEG data URL). */
  packPhoto?: string;
}

/** Start state for the confirm screen: everything as ordered — or, waiting for a second sign-off, what the first
 *  person confirmed, so the second person checks exactly that. */
export function draftConfirmation(vo: VendorOrder): ConfirmInput {
  if (vo.confirmDraft) return { ...vo.confirmDraft.input, lines: { ...vo.confirmDraft.input.lines } };
  return {
    lines: Object.fromEntries(vo.lines.map((l) => [l.id, { qtyConfirmed: l.qtyConfirmed ?? l.qtyOrdered, change: l.change }])),
    boxesPacked: vo.boxesPacked ?? vo.shipment.estBoxes,
    heavyBoxesPacked: vo.heavyBoxesPacked ?? vo.shipment.estHeavyBoxes,
    newDayOffer: vo.newDayOffer,
    vendorNote: vo.vendorNote,
  };
}

/** What the confirm screen starts with. First confirmation: the vendor counts the boxes (0, not the planner's
 *  estimate). Waiting for a second sign-off: exactly what the first person sent, boxes included, so the second person
 *  can approve it as it is (Sea World, 20/12: the boxes were reset to 0 and "Approve" never showed). */
export function confirmScreenStart(vo: VendorOrder): ConfirmInput {
  const d = draftConfirmation(vo);
  // Not counted yet: "I'll count when I pack" (founder 29/12: Gourmet Foods packs the morning after confirming).
  return vo.boxesPacked == null && !vo.confirmDraft ? { ...d, boxesPacked: null, heavyBoxesPacked: null } : d;
}

/** Fill in the implied change: fewer than ordered = short, none = out. */
export function normalizeLine(line: OrderLine, c: LineConfirmation, byWeight = false, s = confirmSettings): LineConfirmation {
  // By weight: the real weight (2 decimals) up to ordered + 20%; whole units otherwise, up to what was ordered.
  const top = byWeight ? maxWeight(line, s) : line.qtyOrdered;
  const raw = byWeight ? Math.round(c.qtyConfirmed * 100) / 100 : c.qtyConfirmed;
  const qty = Math.max(0, Math.min(raw, top));
  const change = c.change;
  if (change?.kind === "out" || change?.kind === "swap") return { qtyConfirmed: 0, change };
  if (change?.kind === "price") return { qtyConfirmed: qty, change };
  if (qty === 0) return { qtyConfirmed: 0, change: { kind: "out", reason: change?.reason } };
  const shortBelow = byWeight ? line.qtyOrdered * (1 - s.catchWeightTolerance) : line.qtyOrdered;
  if (qty < shortBelow - 1e-9) return { qtyConfirmed: qty, change: { kind: "short", reason: change?.reason } };
  return { qtyConfirmed: qty, change: null }; // as ordered, or a real weight within ±20%: invoiced at that weight
}

/** Everything that would stop the vendor confirming. Empty = OK. */
export function validateConfirmation(vo: VendorOrder, input: ConfirmInput, vendor: Vendor, weighed: Weighed = none): string[] {
  const errors: string[] = [];
  let shipsSomething = false;
  for (const line of vo.lines) {
    const raw = input.lines[line.id];
    if (!raw) {
      errors.push(`${line.name}: missing`);
      continue;
    }
    if (weighed(line) && raw.qtyConfirmed > maxWeight(line) + 1e-9) errors.push(`${line.name}: over ${maxWeight(line)} ${line.unit} — send ${maxWeight(line)} or call the kitchen`);
    const c = normalizeLine(line, raw, weighed(line));
    if (c.change?.kind === "swap") {
      if (!(c.change.qty > 0)) errors.push(`${line.name}: how many of the swap?`);
      if (!c.change.productId) errors.push(`${line.name}: pick the product you're offering as a swap`);
      else if (c.change.productId === line.productId) errors.push(`${line.name}: pick a different product to swap`);
      shipsSomething = true;
    }
    if (c.change?.kind === "price") {
      if (!(c.change.newPrice > 0)) errors.push(`${line.name}: enter the new price`);
      else if (cents(c.change.newPrice) === cents(line.price)) errors.push(`${line.name}: the new price is the same as the old one`);
    }
    if (c.qtyConfirmed > 0) shipsSomething = true;
  }

  if (input.boxesPacked == null) {
    // Counted at the drop. Nothing to send needs no count at all.
    if (input.heavyBoxesPacked != null) errors.push("Count the heavy boxes with the boxes, when you pack");
  } else {
    if (shipsSomething) {
      if (!Number.isInteger(input.boxesPacked) || input.boxesPacked < 1) errors.push("How many boxes did you pack?");
    } else if (input.boxesPacked !== 0) {
      errors.push("Nothing ships, so boxes packed should be 0");
    }
    const heavy = input.heavyBoxesPacked ?? 0;
    if (!Number.isInteger(heavy) || heavy < 0 || heavy > input.boxesPacked) errors.push("Heavy boxes can't be more than boxes packed");
  }

  if (input.newDayOffer) {
    const d = input.newDayOffer;
    if (d <= vo.shipment.deliveryDate) errors.push("The new day must be after the original day");
    else if (weekdayOf(d) === 0) errors.push("No deliveries on Sunday");
    else if (marketClosedOn(d)) errors.push(`No deliveries on ${formatDay(d)} (${marketClosedOn(d)})`);
    else if (!vendor.deliveryDays.includes(weekdayOf(d))) errors.push(`${vendor.name} doesn't deliver on ${formatDay(d)}`);
  }
  return errors;
}

/** Days a vendor can offer instead: the next days it delivers after the original (never a day MarketBVI is closed, 25–26/12). */
export function newDayOptions(vo: VendorOrder, vendor: Vendor, count = 4): string[] {
  const out: string[] = [];
  for (let i = 1; out.length < count && i <= 14; i++) {
    const d = addDays(vo.shipment.deliveryDate, i);
    if (weekdayOf(d) !== 0 && !marketClosedOn(d) && vendor.deliveryDays.includes(weekdayOf(d))) out.push(d);
  }
  return out;
}

/** The same confirmation, whatever the photo: lines, boxes, another day, note. */
export function sameConfirmation(a: ConfirmInput, b: ConfirmInput): boolean {
  const key = (c: ConfirmInput) =>
    JSON.stringify([
      Object.keys(c.lines).sort().map((id) => [id, c.lines[id].qtyConfirmed, c.lines[id].change ?? null]),
      c.boxesPacked, c.heavyBoxesPacked, c.newDayOffer ?? null, (c.vendorNote ?? "").trim(),
    ]);
  return key(a) === key(b);
}

/**
 * What a confirmation does for this vendor (Sea World, 20/12: two people sign off each order):
 * - "confirm": one sign-off is enough (most vendors; the order desk confirming for the vendor by phone).
 * - "propose": the first sign-off: saved, waiting for a different person to approve. The kitchen still sees it as
 *   not yet confirmed.
 * - "approve": a different person sends exactly what was proposed: confirmed.
 * Someone who changes a proposal makes a new proposal of their own, for the other person to approve.
 */
export function confirmStep(vo: VendorOrder, input: ConfirmInput, vendor: Vendor, who: string, onBehalf = false): "confirm" | "propose" | "approve" {
  if (!vendor.twoPersonConfirm || onBehalf) return "confirm";
  const d = vo.confirmDraft;
  if (d && d.by !== who && sameConfirmation(d.input, input)) return "approve";
  return "propose";
}

/** The first of two sign-offs: checked like a confirmation, kept aside until a second person approves it. */
export function proposeConfirmation(vo: VendorOrder, input: ConfirmInput, vendor: Vendor, who: string, at: string, weighed: Weighed = none): VendorOrder {
  const errors = validateConfirmation(vo, input, vendor, weighed);
  if (errors.length) throw new Error(errors.join(". "));
  const { packPhoto, ...rest } = input;
  const photo = packPhoto ?? vo.packPhoto;
  return { ...vo, confirmDraft: { input: { ...rest, vendorNote: rest.vendorNote.trim() }, by: who, at }, ...(photo ? { packPhoto: photo } : {}) };
}

/** Apply a valid confirmation. Throws if invalid (the repo calls this; the UI validates first). */
export function applyConfirmation(vo: VendorOrder, input: ConfirmInput, vendor: Vendor, who: string, at: string, weighed: Weighed = none): VendorOrder {
  const errors = validateConfirmation(vo, input, vendor, weighed);
  if (errors.length) throw new Error(errors.join(". "));
  const lines = vo.lines.map((l) => {
    const c = normalizeLine(l, input.lines[l.id], weighed(l));
    // A changed change needs a fresh answer from the chef.
    const same = JSON.stringify(c.change) === JSON.stringify(l.change);
    return { ...l, qtyConfirmed: c.qtyConfirmed, change: c.change, answer: same ? l.answer : null };
  });
  const { confirmDraft: _waiting, ...base } = vo; // a second sign-off, if any, is done
  const photo = input.packPhoto ?? vo.packPhoto;
  const next: VendorOrder = {
    ...base,
    ...(photo ? { packPhoto: photo } : {}),
    lines,
    // Nothing to send never waits for a count.
    boxesPacked: input.boxesPacked ?? (lines.some((l) => (l.qtyConfirmed ?? 0) > 0) ? null : 0),
    heavyBoxesPacked: input.boxesPacked == null ? (lines.some((l) => (l.qtyConfirmed ?? 0) > 0) ? null : 0) : (input.heavyBoxesPacked ?? 0),
    newDayOffer: input.newDayOffer,
    newDayAnswer: input.newDayOffer === vo.newDayOffer ? vo.newDayAnswer : null,
    vendorNote: input.vendorNote.trim(),
    confirmedAt: at,
    confirmedBy: who,
    status: "confirmed",
  };
  next.status = changeCount(next) > 0 ? "confirmed_with_changes" : "confirmed";
  return next;
}

export function changeCount(vo: VendorOrder): number {
  return vo.lines.filter((l) => l.change).length + (vo.newDayOffer ? 1 : 0);
}

/** Plain-English line for the buyer and the thread. */
export function describeChange(line: OrderLine): string | null {
  const c = line.change;
  if (!c) return null;
  const why = c.reason ? ` — ${c.reason}` : "";
  switch (c.kind) {
    case "short":
      return `${line.name}: ${line.qtyConfirmed} of ${qtyUnit(line.qtyOrdered, line.unit)}${why}`;
    case "out":
      return `${line.name}: out of stock${c.backOn ? `, back ${formatDay(c.backOn)}` : ""}${why}`;
    case "swap":
      if (!c.productId) return `${line.name}: swap — pick the product you're offering`;
      return `${line.name} → ${c.qty} ${unitsWord(c.unit, c.qty)} ${c.name} at ${usd(c.price)}/${c.unit}${why}`;
    case "price":
      return `${line.name}: price ${usd(line.price)} → ${usd(c.newPrice)}/${line.unit}${why}`;
  }
}

/** A by-weight line invoiced at its real weight (no change to answer): "Mahi mahi: weighed 3.4 lb, $42.47". */
export function weighedNote(line: OrderLine): string | null {
  if (line.change || line.qtyConfirmed == null || line.qtyConfirmed === line.qtyOrdered) return null;
  return `${line.name}: weighed ${line.qtyConfirmed} ${line.unit} (ordered ${line.qtyOrdered}), ${usd(Math.round(line.qtyConfirmed * line.price * 100) / 100)}`;
}

/** What the buyer is invoiced for a weighed line, also when the vendor changed its price (at the new price
 *  unless declined). null = not weighed differently, or a swap / shortage (shown as the change instead). */
export function weighed(line: OrderLine): { qty: number; amount: number } | null {
  if (line.qtyConfirmed == null || line.qtyConfirmed === line.qtyOrdered) return null;
  if (line.change && line.change.kind !== "price") return null;
  const price = line.change?.kind === "price" && line.answer?.choice !== "decline" ? line.change.newPrice : line.price;
  return { qty: line.qtyConfirmed, amount: cents(line.qtyConfirmed * price) };
}

/** Goods value as confirmed (proposed swaps and prices included, pending the chef's answer). */
export function confirmedGoods(vo: VendorOrder): number {
  return cents(
    vo.lines.reduce((n, l) => {
      if (l.qtyConfirmed === null) return n + l.price * l.qtyOrdered;
      if (l.change?.kind === "swap") return n + l.change.price * l.change.qty;
      const price = l.change?.kind === "price" ? l.change.newPrice : l.price;
      return n + price * l.qtyConfirmed;
    }, 0),
  );
}

const orderNo = (orderId: string) => Number(orderId.replace(/\D/g, "")) || 0;

/** Gun Creek trips of one order on a day (one per sailing), with the boxes earlier orders of the same property
 *  already put on each trip. `others` = the property's other vendor orders (any order; only earlier ones count). */
export function gunCreekTrips(sh: VendorOrder[], others: VendorOrder[], boxes: (v: VendorOrder) => number) {
  const gc = sh.filter((v) => v.shipment.route === "speedys_gun_creek");
  // The planner only ever plans the normal sailing: a later one is a move (the vendor missed the boat, or the
  // desk moved it). The kitchen is never charged for that extra run (founder 13/12), so for the charge every
  // Gun Creek shipment of the day counts on its planned trip. MarketBVI's cost of the extra run is written in
  // the order's history when it is moved.
  const trip = (v: VendorOrder) => (v.shipment.sailing ? "planned" : "");
  const sailings = [...new Set(gc.map(trip))];
  const me = orderNo(sh[0]?.orderId ?? "");
  return sailings.map((sailing) => ({
    boxes: gc.filter((v) => trip(v) === sailing).reduce((n, v) => n + boxes(v), 0),
    before: others
      .filter(
        (v) =>
          v.status !== "removed" &&
          v.propertyId === sh[0]?.propertyId &&
          orderNo(v.orderId) < me &&
          v.shipment.route === "speedys_gun_creek" &&
          v.shipment.deliveryDate === sh[0]?.shipment.deliveryDate &&
          trip(v) === sailing,
      )
      .reduce((n, v) => n + boxes(v), 0),
  }));
}

/** MarketBVI charges per delivery day, from packed boxes where vendors have confirmed and estimates where not.
 *  Goods are after the chef's answers; removed vendors don't count. Gun Creek: one fee per trip, shared with the
 *  property's earlier orders on the same sailing (`others`). */
export function chargesForVendorOrders(all: VendorOrder[], others: VendorOrder[] = []): DayCharges[] {
  const vos = all.filter((v) => v.status !== "removed");
  const days = [...new Set(vos.map((v) => v.shipment.deliveryDate))].sort();
  return days.map((deliveryDate) => {
    const sh = vos.filter((v) => v.shipment.deliveryDate === deliveryDate);
    const boxes = (v: VendorOrder) => v.boxesPacked ?? v.shipment.estBoxes;
    const heavy = (v: VendorOrder) => v.heavyBoxesPacked ?? v.shipment.estHeavyBoxes;
    const speedys = sh.filter((v) => v.shipment.route === "speedys_gun_creek" || v.shipment.route === "speedys_spanish_town");
    return {
      deliveryDate,
      charges: computeCharges({
        goods: sh.reduce((n, v) => n + finalGoods(v), 0),
        gunCreekBoxes: sh.filter((v) => v.shipment.route === "speedys_gun_creek").reduce((n, v) => n + boxes(v), 0),
        gunCreekTrips: gunCreekTrips(sh, others, boxes),
        speedysBoxes: speedys.reduce((n, v) => n + boxes(v), 0),
        speedysHeavyBoxes: speedys.reduce((n, v) => n + heavy(v), 0),
      }),
    };
  });
}

export const isConfirmed = (vo: VendorOrder) => vo.status !== "sent";

/** Changes waiting for the chef across a whole order. */
export function orderChangeCount(vos: VendorOrder[]): number {
  return vos.reduce((n, v) => n + changeCount(v), 0);
}

export type ConfirmUrgency = "waiting" | "due_now" | "late";

/** Order desk view of an unconfirmed vendor order: waiting until its confirm-by (1 pm; 2:30 pm for a late addition),
 *  due now for 15 minutes, then late (call). */
export function confirmUrgency(vo: VendorOrder, now: Date): ConfirmUrgency {
  const by = Date.parse(vo.confirmBy);
  const callAfter = tortolaInstant(orderDay(vo.shipment.deliveryDate), plannerSettings.orderDeskCallAt).getTime() - tortolaInstant(orderDay(vo.shipment.deliveryDate), plannerSettings.vendorConfirmBy).getTime();
  if (now.getTime() < by) return "waiting";
  if (now.getTime() < by + callAfter) return "due_now";
  return "late";
}
