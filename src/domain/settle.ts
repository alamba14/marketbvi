// Flow 5: the money. Two separate flows (developer brief §3, payments guide):
//  1. MarketBVI's charges → the buyer's card, per order-day, when the vendors confirm
//     (or at the 3 pm answer deadline, whichever is first). Weekly adjustment for credits and shorts.
//  2. Goods → each vendor, by the buyer's own bank, at month end: one statement per
//     vendor (invoices − approved credits), approved once, one bulk bank file.
//     MarketBVI never holds goods money. Disputes never block undisputed lines.
// Pure rules — no I/O.
import { answerDeadline, finalGoods } from "./answers";
import { chargesForVendorOrders } from "./confirm";
import { addDays, formatDay, todayISO, weekdayOf } from "./dates";
import { cents, serviceAdjustment, usd } from "./money";
import { paySettings, publicHolidays } from "./settings";
import type { CardCharge, PaymentLine, PaymentRun, Property, Vendor, VendorOrder } from "./types";

/** A MarketBVI charge that counts as made: on the card (charged / refunded), or recorded for bank transfer (owed / paid). */
export const settled = (c: CardCharge) => c.status === "charged" || c.status === "refunded" || c.status === "owed" || c.status === "paid";

// ── Order-days ────────────────────────────────────────────────────────────────

export interface OrderDay {
  orderId: string;
  propertyId: string;
  deliveryDate: string;
  vos: VendorOrder[];
}

/** Live vendor orders grouped by (order, delivery day) — the unit MarketBVI charges. */
export function orderDays(vos: VendorOrder[]): OrderDay[] {
  const map = new Map<string, OrderDay>();
  for (const v of vos) {
    if (v.status === "removed") continue;
    const k = `${v.orderId}|${v.shipment.deliveryDate}`;
    const d = map.get(k) ?? { orderId: v.orderId, propertyId: v.propertyId, deliveryDate: v.shipment.deliveryDate, vos: [] };
    d.vos.push(v);
    map.set(k, d);
  }
  return [...map.values()];
}

/** Charge when every vendor has confirmed, or at the 3 pm answer deadline on the order day, whichever is first. */
export function chargeDue(day: OrderDay, now: Date): boolean {
  const confirmed = day.vos.filter((v) => v.status !== "sent");
  if (!confirmed.length) return false;
  // A vendor counting its boxes when it packs (founder 29/12): wait for the count at the drop, so transport and
  // freight are charged on real boxes. Still not counted once the delivery day is over: charge on the estimate.
  const uncounted = confirmed.some((v) => v.status !== "removed" && v.boxesPacked == null);
  if (uncounted && now.getTime() < endOfDeliveryDay(day.deliveryDate)) return false;
  if (confirmed.length === day.vos.length) return true;
  return day.vos.some((v) => now >= answerDeadline(v));
}

/** Midnight at the end of the delivery day, Tortola time (UTC−4, no daylight saving). */
const endOfDeliveryDay = (date: string) => Date.parse(`${date}T23:59:59-04:00`);

/** What to charge for an order-day: service + Gun Creek + Speedy's freight + card fee (0 since 8/12), from confirmed vendors. */
export function orderDayCharge(day: OrderDay, others: VendorOrder[] = []) {
  const confirmed = day.vos.filter((v) => v.status !== "sent");
  const c = chargesForVendorOrders(confirmed, others).find((x) => x.deliveryDate === day.deliveryDate)!.charges;
  return { service: c.serviceCharge, gunCreek: c.gunCreek, freight: c.freight, cardFee: c.cardFee, amount: c.total };
}

// ── Weekly adjustment ────────────────────────────────────────────────────────

export const approvedCredits = (vo: VendorOrder) => cents(vo.credits.filter((c) => c.status === "approved").reduce((n, c) => n + c.amount, 0));

/** Goods actually delivered, after the chef's answers and approved credits. */
export const deliveredGoods = (vo: VendorOrder) => cents(finalGoods(vo) - approvedCredits(vo));

/** Settled = every vendor checked in (or auto-accepted) and no credit still waiting for the vendor. */
export function daySettled(day: OrderDay): boolean {
  return day.vos.every((v) => v.status === "checked_in" && !v.credits.some((c) => c.status === "requested"));
}

/** Service charge charged so far for an order-day (order charge + earlier adjustments). */
export function serviceChargedFor(day: OrderDay, charges: CardCharge[]): number {
  const order = charges.filter((c) => c.kind === "order" && c.orderId === day.orderId && c.deliveryDate === day.deliveryDate && settled(c));
  const adj = charges
    .filter((c) => c.kind === "adjustment" && settled(c))
    .flatMap((c) => c.covers ?? [])
    .filter((x) => x.orderId === day.orderId && x.deliveryDate === day.deliveryDate);
  return cents(order.reduce((n, c) => n + c.service, 0) + adj.reduce((n, x) => n + x.serviceDelta, 0));
}

/** Monday of the week (ISO) a date falls in. */
export function weekStart(iso: string): string {
  const wd = weekdayOf(iso);
  return addDays(iso, wd === 0 ? -6 : 1 - wd);
}

export interface AdjustmentDraft {
  propertyId: string;
  weekOf: string;
  covers: { orderId: string; deliveryDate: string; serviceDelta: number }[];
  service: number;
  cardFee: number;
  amount: number;
}

/**
 * One refund or top-up per buyer per week, for settled order-days whose service charge
 * should change. Runs after the week ends (Monday), or now when forced by the order desk.
 */
export function adjustmentsDue(vos: VendorOrder[], charges: CardCharge[], today: string, force = false): AdjustmentDraft[] {
  const byKey = new Map<string, AdjustmentDraft>();
  for (const day of orderDays(vos)) {
    if (!daySettled(day)) continue;
    const charged = charges.some((c) => c.kind === "order" && c.orderId === day.orderId && c.deliveryDate === day.deliveryDate && settled(c));
    if (!charged) continue;
    // Already in an adjustment that failed or is waiting (declined card): it's retried, never made again.
    const waiting = charges.some((c) => c.kind === "adjustment" && (c.status === "failed" || c.status === "pending") && (c.covers ?? []).some((x) => x.orderId === day.orderId && x.deliveryDate === day.deliveryDate));
    if (waiting) continue;
    const week = weekStart(day.deliveryDate);
    if (!force && today < addDays(week, 7)) continue;
    const delivered = cents(day.vos.reduce((n, v) => n + deliveredGoods(v), 0));
    const a = serviceAdjustment(delivered, serviceChargedFor(day, charges));
    if (a.serviceDelta === 0) continue;
    const k = `${day.propertyId}|${week}`;
    const d = byKey.get(k) ?? { propertyId: day.propertyId, weekOf: week, covers: [], service: 0, cardFee: 0, amount: 0 };
    d.covers.push({ orderId: day.orderId, deliveryDate: day.deliveryDate, serviceDelta: a.serviceDelta });
    d.service = cents(d.service + a.serviceDelta);
    d.cardFee = cents(d.cardFee + a.cardFee);
    d.amount = cents(d.amount + a.total);
    byKey.set(k, d);
  }
  return [...byKey.values()];
}

// ── Month statement and pay run ──────────────────────────────────────────────

export const monthOf = (iso: string) => iso.slice(0, 7);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

/** The property's month-end pay run: its pay day in the following month. */
/** Day `day` of the month after `month` ("2026-12", 3 → "2027-01-03"). */
function nextMonthDay(month: string, day: number): string {
  const [y, m] = month.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
const businessDay = (iso: string) => weekdayOf(iso) >= 1 && weekdayOf(iso) <= 5 && !publicHolidays[iso];
/**
 * Paid by: the same day for everyone, the 3rd of the next month (paySettings.payByDay). When the 3rd isn't a
 * business day (weekend or public holiday), the last business day of the 1st–3rd window; when the window has none
 * (January 2027: holiday, Saturday, Sunday), the first business day after it. `property` kept for callers.
 */
export function payDateFor(_property: Property, month: string): string {
  const by = nextMonthDay(month, paySettings.payByDay);
  for (let d = by; d >= nextMonthDay(month, paySettings.statementOpensDay); d = addDays(d, -1)) if (businessDay(d)) return d;
  let d = addDays(by, 1);
  while (!businessDay(d)) d = addDays(d, 1);
  return d;
}
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
/** "between the 1st and the 3rd of the next month" — from the settings, for every screen that explains pay day. */
export const payWindowText = () => `between the ${ordinal(paySettings.statementOpensDay)} and the ${ordinal(paySettings.payByDay)} of the next month`;
/** The statement opens (can be approved and paid) once the month has closed: the 1st of the next month. */
export const previewDateFor = (_property: Property, month: string) => nextMonthDay(month, paySettings.statementOpensDay);

export const invoiceNumber = (vo: VendorOrder) => `INV-${vo.id}`;

export interface StatementInvoice {
  vo: VendorOrder;
  number: string;
  goods: number;
  credits: number; // approved
  held: number; // requested + disputed
  amount: number; // goods − approved credits − held
}

export interface Statement {
  propertyId: string;
  vendorId: string;
  month: string;
  invoices: StatementInvoice[];
  released: { creditId: string; amount: number; from: string }[];
  /** Delivered this month but not yet checked in — joins when checked in or auto-accepted. */
  waiting: VendorOrder[];
  goods: number;
  credits: number;
  held: number;
  releasedTotal: number;
  toPay: number;
}

/** A vendor's running statement for one property and month (before the run is approved). */
export function statementFor(property: Property, vendorId: string, month: string, vos: VendorOrder[], runs: PaymentRun[]): Statement {
  const mine = vos.filter((v) => v.propertyId === property.id && v.vendorId === vendorId && v.status !== "removed" && monthOf(v.shipment.deliveryDate) === month);
  const alreadyPaid = new Set(runs.flatMap((r) => r.lines.flatMap((l) => l.invoices.map((i) => i.vendorOrderId))));
  const invoices: StatementInvoice[] = mine
    .filter((v) => v.status === "checked_in" && !alreadyPaid.has(v.id))
    .map((vo) => {
      const goods = finalGoods(vo);
      const credits = approvedCredits(vo);
      const held = cents(vo.credits.filter((c) => c.status === "requested" || c.status === "disputed").reduce((n, c) => n + c.amount, 0));
      return { vo, number: invoiceNumber(vo), goods, credits, held, amount: cents(goods - credits - held) };
    });
  // Held in an earlier run, since rejected (vendor right) and not yet released → pay now.
  const releasedIds = new Set(runs.flatMap((r) => r.lines.flatMap((l) => l.released.map((x) => x.creditId))));
  const released = runs
    .filter((r) => r.propertyId === property.id && r.month < month)
    .flatMap((r) => r.lines.filter((l) => l.vendorId === vendorId).flatMap((l) => l.held.map((h) => ({ ...h, from: r.month }))))
    .filter((h) => !releasedIds.has(h.creditId) && vos.some((v) => v.credits.some((c) => c.id === h.creditId && c.status === "rejected")));
  const sum = (xs: number[]) => cents(xs.reduce((n, x) => n + x, 0));
  const releasedTotal = sum(released.map((r) => r.amount));
  return {
    propertyId: property.id,
    vendorId,
    month,
    invoices,
    released,
    waiting: mine.filter((v) => v.status !== "checked_in" && v.status !== "sent"),
    goods: sum(invoices.map((i) => i.goods)),
    credits: sum(invoices.map((i) => i.credits)),
    held: sum(invoices.map((i) => i.held)),
    releasedTotal,
    toPay: cents(sum(invoices.map((i) => i.amount)) + releasedTotal),
  };
}

export function statementsFor(property: Property, month: string, vendors: Vendor[], vos: VendorOrder[], runs: PaymentRun[]): Statement[] {
  return vendors
    .map((v) => statementFor(property, v.id, month, vos, runs))
    .filter((s) => s.invoices.length || s.waiting.length || s.released.length);
}

/** Approve: snapshot every vendor's statement into one pay run. */
export function buildPaymentRun(property: Property, month: string, vendors: Vendor[], vos: VendorOrder[], runs: PaymentRun[], by: string, at: string): PaymentRun {
  if (runs.some((r) => r.propertyId === property.id && r.month === month)) throw new Error(`${monthLabel(month)} is already approved`);
  const sts = statementsFor(property, month, vendors, vos, runs).filter((s) => s.invoices.length || s.released.length);
  if (!sts.length) throw new Error("Nothing to pay yet");
  const lines: PaymentLine[] = sts.map((s) => ({
    vendorId: s.vendorId,
    invoices: s.invoices.map((i) => ({ vendorOrderId: i.vo.id, amount: i.amount })),
    credits: s.invoices.flatMap((i) => i.vo.credits.filter((c) => c.status === "approved").map((c) => ({ creditId: c.id, amount: c.amount }))),
    held: s.invoices.flatMap((i) => i.vo.credits.filter((c) => c.status === "requested" || c.status === "disputed").map((c) => ({ creditId: c.id, amount: c.amount }))),
    released: s.released.map(({ creditId, amount }) => ({ creditId, amount })),
    total: s.toPay,
  }));
  return {
    id: `PR-${property.id}-${month}`,
    propertyId: property.id,
    month,
    // Approved after pay day: the bank file carries today's date, never a date the bank would refuse as past.
    payDate: [payDateFor(property, month), todayISO(new Date(at))].sort().pop()!,
    approvedAt: at,
    approvedBy: by,
    lines,
    total: cents(lines.reduce((n, l) => n + l.total, 0)),
  };
}

export type RunStatus = "open" | "preview" | "due" | "late" | "approved" | "sent" | "paid";

export function runStatus(property: Property, month: string, run: PaymentRun | undefined, today: string): RunStatus {
  const pay = payDateFor(property, month);
  if (run) {
    if (run.sentAt && run.lines.every((l) => l.receivedAt)) return "paid";
    if (run.sentAt) return "sent";
    return today > addDays(pay, 3) ? "late" : "approved";
  }
  if (today > addDays(pay, 3)) return "late";
  if (today >= pay) return "due";
  if (today >= previewDateFor(property, month)) return "preview";
  // Rehearsal kitchen (founder 17/12): its statement can be approved and paid straight away, so a trial order
  // runs to the end in one sitting. Real kitchens wait for the month to close.
  if (property.test) return "preview";
  return "open";
}

export const runStatusLabel: Record<RunStatus, string> = {
  open: "Running",
  preview: "Preview — approve by pay day",
  due: "Pay day — approve now",
  late: "Late",
  // Trial (15/12): no bank file while bank details are on hold; the kitchen pays vendors itself and marks it paid.
  approved: paySettings.bankDetailsRequired ? "Approved — send to the bank" : "Approved — pay the vendors",
  sent: paySettings.bankDetailsRequired ? "Sent to the bank" : "Marked paid",
  paid: "Paid",
};

/** Days past the pay date (late-payment ladder: +3 vendors see "late", +7, +15, +30 escalate). */
export function daysLate(payDate: string, today: string): number {
  const d = (Date.parse(today) - Date.parse(payDate)) / 86_400_000;
  return Math.max(0, Math.floor(d));
}

/**
 * Bulk payment file for the buyer's bank. Generic CSV until CIBC FirstCaribbean, FirstBank and
 * Republic Bank send their formats. Account numbers are masked here; the real file is built
 * server-side from encrypted bank details.
 */
export function bankFileCsv(run: PaymentRun, property: Property, vendors: Vendor[]): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = [["Payee", "Bank", "Account", "Amount USD", "Reference", "Value date"]];
  for (const l of run.lines.filter((x) => x.total > 0)) {
    const v = vendors.find((x) => x.id === l.vendorId)!;
    // Plain letters only ("XXXX1123", not "••••1123"), so Excel and bank portals read it.
    rows.push([v.name, v.bankName, v.accountMasked.replace(/[•*·]/g, "X"), l.total.toFixed(2), `${property.name} ${monthLabel(run.month)} MarketBVI ${run.id}`, run.payDate]);
  }
  return "\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\n") + "\n";
}

/** Plain-text remittance advice for one vendor. */
/** `poOf` gives each vendor order's PO number (the one the vendor quoted on its invoice), shown beside it when it differs. */
export function remittanceText(run: PaymentRun, line: PaymentLine, property: Property, vendor: Vendor, poOf?: (vendorOrderId: string) => string | undefined): string {
  // Each invoice in full, then what came off it (approved credits, credits still being decided), then the total.
  // Credit ids start with their vendor order id ("MB-3001-RW-C1"), which ties each credit to its invoice.
  const of = (voId: string, xs: { creditId: string; amount: number }[]) => xs.filter((x) => x.creditId.startsWith(`${voId}-C`));
  const money = (n: number) => usd(n); // "$2,688.00", like every screen
  const rows: string[] = [];
  for (const i of line.invoices) {
    const credits = of(i.vendorOrderId, line.credits);
    const held = of(i.vendorOrderId, line.held);
    const full = cents(i.amount + credits.reduce((n, c) => n + c.amount, 0) + held.reduce((n, h) => n + h.amount, 0));
    const po = poOf?.(i.vendorOrderId);
    rows.push(`INV-${i.vendorOrderId}${po && po !== i.vendorOrderId ? ` (PO ${po})` : ""}: ${money(full)}`);
    for (const c of credits) rows.push(`  less credit ${c.creditId}: −${money(c.amount)}`);
    for (const h of held) rows.push(`  held while credit ${h.creditId} is decided: −${money(h.amount)}`);
  }
  for (const r of line.released) rows.push(`Released credit ${r.creditId} (not credited after all): +${money(r.amount)}`);
  return [
    `Remittance advice — ${property.name} → ${vendor.name}`,
    `${monthLabel(run.month)} · pay date ${formatDay(run.payDate)} · ${run.id}`,
    ...rows,
    `Total paid: ${money(line.total)}`,
  ].join("\n");
}
