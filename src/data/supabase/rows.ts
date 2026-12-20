// Domain objects ⇄ Postgres rows (supabase/migrations 0001–0005). Pure functions, unit-tested
// by a round trip, so the Postgres store can't silently drop a field.
import type {
  PoSetup,
  BoxCheckpoint, CardCharge, CardOnFile, CheckIn, CheckInLine, CreditRequest, Order, OrderEvent, OrderLine, PaymentLine, PaymentRun, Problem, Product, Property, Vendor, VendorOrder,
} from "@/domain/types";

type Row = Record<string, unknown>;

// Drivers return numerics as strings, times as HH:MM:SS, dates/timestamps as strings or Date.
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const hhmm = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 5));
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const ts = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string).toISOString());
const json = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const opt = <T>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);
/** Drop undefined keys so a round trip is exact. */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

// ── orders + order_events ────────────────────────────────────────────────────
export function orderToRow(o: Order): Row {
  return { id: o.id, property_id: o.propertyId, placed_by: o.placedBy, placed_at: o.placedAt, requested_date: o.requestedDate, status: o.status, estimated_charges: JSON.stringify(o.estimatedCharges) };
}
export function eventToRow(orderId: string, e: OrderEvent): Row {
  return { order_id: orderId, at: e.at, who: e.who, on_behalf_of: e.onBehalfOf ?? null, text: e.text };
}
export function rowToOrder(r: Row, events: Row[], vendorOrderIds: string[]): Order {
  return {
    id: String(r.id), propertyId: String(r.property_id), placedBy: String(r.placed_by), placedAt: ts(r.placed_at)!, requestedDate: day(r.requested_date)!,
    status: r.status as Order["status"], vendorOrderIds, estimatedCharges: json(r.estimated_charges),
    events: events.map((e) => clean({ at: ts(e.at)!, who: String(e.who), onBehalfOf: opt(e.on_behalf_of as string | null), text: String(e.text) })),
  };
}

// ── vendor_orders + children ─────────────────────────────────────────────────
export interface VendorOrderRows {
  vendorOrder: Row;
  lines: Row[];
  checkpoints: Row[];
  checkIn: Row | null;
  checkInLines: Row[];
  credits: Row[];
}

export function vendorOrderToRows(vo: VendorOrder): VendorOrderRows {
  const s = vo.shipment;
  return {
    vendorOrder: {
      id: vo.id, order_id: vo.orderId, vendor_id: vo.vendorId, property_id: vo.propertyId, status: vo.status,
      delivery_date: s.deliveryDate, route: s.route, drop_point: s.dropPoint, drop_by: s.dropBy, sailing: s.sailing, eta: s.eta, arrives_at: s.arrivesAt,
      goods: s.goods, est_boxes: s.estBoxes, est_heavy_boxes: s.estHeavyBoxes, planner_note: s.note,
      boxes_packed: vo.boxesPacked, heavy_boxes_packed: vo.heavyBoxesPacked, note: vo.note, confirm_by: vo.confirmBy,
      confirmed_at: vo.confirmedAt, confirmed_by: vo.confirmedBy, new_day_offer: vo.newDayOffer,
      new_day_answer: vo.newDayAnswer ? JSON.stringify(vo.newDayAnswer) : null, vendor_note: vo.vendorNote, reminders: vo.reminders,
      po_number: vo.poNumber ?? null,
      confirm_draft: vo.confirmDraft ? JSON.stringify(vo.confirmDraft) : null,
      pack_photo: vo.packPhoto ?? null,
    },
    lines: vo.lines.map((l) => ({
      id: l.id, vendor_order_id: vo.id, product_id: l.productId, name: l.name, pack: l.pack, unit: l.unit, qty_ordered: l.qtyOrdered, qty_confirmed: l.qtyConfirmed,
      price: l.price, change: l.change ? JSON.stringify(l.change) : null, answer: l.answer ? JSON.stringify(l.answer) : null, added_for: l.addedFor ?? null,
    })),
    checkpoints: vo.checkpoints.map((c) => ({ vendor_order_id: vo.id, stage: c.stage, count: c.count, at: c.at, recorded_by: c.by, receiver: c.receiver ?? null, photo_path: c.photo ?? null, temp_f: c.tempF ?? null })),
    checkIn: vo.checkIn
      ? { vendor_order_id: vo.id, at: vo.checkIn.at, recorded_by: vo.checkIn.by, signed_by: vo.checkIn.signedBy, boxes: vo.checkIn.boxes, temp_f: vo.checkIn.tempF ?? null, auto: !!vo.checkIn.auto }
      : null,
    checkInLines: (vo.checkIn?.lines ?? []).map((l) => ({ vendor_order_id: vo.id, line_id: l.lineId, result: l.result, reason: l.reason ?? null, qty: l.qty ?? null, note: l.note ?? null, photo_path: l.photo ?? null })),
    credits: vo.credits.map((c) => ({
      id: c.id, vendor_order_id: vo.id, line_id: c.lineId, reason: c.reason, qty: c.qty, amount: c.amount, note: c.note ?? null, photo_path: c.photo ?? null, status: c.status,
      requested_at: c.requestedAt, decided_at: c.decidedAt ?? null, decided_by: c.decidedBy ?? null, dispute_reason: c.disputeReason ?? null,
    })),
  };
}

export function rowsToVendorOrder(r: VendorOrderRows): VendorOrder {
  const v = r.vendorOrder;
  const checkInRow = r.checkIn;
  const ciLines: CheckInLine[] = r.checkInLines.map((l) =>
    clean({ lineId: String(l.line_id), result: l.result as CheckInLine["result"], reason: opt(l.reason as CheckInLine["reason"] | null), qty: opt(num(l.qty) ?? null) ?? undefined, note: opt(l.note as string | null), photo: opt(l.photo_path as string | null) }),
  );
  const checkIn: CheckIn | null = checkInRow
    ? clean({ at: ts(checkInRow.at)!, by: String(checkInRow.recorded_by), signedBy: String(checkInRow.signed_by), boxes: num(checkInRow.boxes)!, tempF: opt(num(checkInRow.temp_f)) ?? undefined, lines: ciLines, auto: checkInRow.auto ? true : undefined })
    : null;
  return {
    id: String(v.id), orderId: String(v.order_id), vendorId: String(v.vendor_id), propertyId: String(v.property_id), status: v.status as VendorOrder["status"],
    shipment: {
      vendorId: String(v.vendor_id), deliveryDate: day(v.delivery_date)!, route: v.route as VendorOrder["shipment"]["route"], dropPoint: v.drop_point as VendorOrder["shipment"]["dropPoint"],
      dropBy: hhmm(v.drop_by)!, sailing: hhmm(v.sailing), eta: hhmm(v.eta)!, arrivesAt: String(v.arrives_at), estBoxes: num(v.est_boxes)!, estHeavyBoxes: num(v.est_heavy_boxes)!,
      goods: num(v.goods)!, note: (v.planner_note as string | null) ?? null, excluded: false,
    },
    lines: r.lines.map(
      (l): OrderLine =>
        clean({
          id: String(l.id), productId: String(l.product_id), name: String(l.name), pack: String(l.pack), unit: String(l.unit), qtyOrdered: num(l.qty_ordered)!, price: num(l.price)!,
          qtyConfirmed: num(l.qty_confirmed), change: l.change ? json(l.change) : null, answer: l.answer ? json(l.answer) : null, addedFor: opt(l.added_for as string | null),
        }),
    ),
    note: String(v.note ?? ""), confirmBy: ts(v.confirm_by)!, confirmedAt: ts(v.confirmed_at), confirmedBy: (v.confirmed_by as string | null) ?? null,
    boxesPacked: num(v.boxes_packed), heavyBoxesPacked: num(v.heavy_boxes_packed), newDayOffer: day(v.new_day_offer),
    newDayAnswer: v.new_day_answer ? json(v.new_day_answer) : null, vendorNote: String(v.vendor_note ?? ""), reminders: num(v.reminders) ?? 0,
    ...(v.po_number ? { poNumber: String(v.po_number) } : {}),
    ...(v.confirm_draft ? { confirmDraft: json(v.confirm_draft) } : {}),
    ...(v.pack_photo ? { packPhoto: String(v.pack_photo) } : {}),
    checkpoints: r.checkpoints.map(
      (c): BoxCheckpoint => clean({ stage: c.stage as BoxCheckpoint["stage"], count: num(c.count)!, at: ts(c.at)!, by: String(c.recorded_by), receiver: opt(c.receiver as string | null), photo: opt(c.photo_path as string | null), tempF: opt(num(c.temp_f)) ?? undefined }),
    ),
    checkIn,
    credits: r.credits.map(
      (c): CreditRequest =>
        clean({
          id: String(c.id), lineId: String(c.line_id), reason: c.reason as CreditRequest["reason"], qty: num(c.qty)!, amount: num(c.amount)!, note: opt(c.note as string | null), photo: opt(c.photo_path as string | null),
          status: c.status as CreditRequest["status"], requestedAt: ts(c.requested_at)!, decidedAt: opt(ts(c.decided_at)), decidedBy: opt(c.decided_by as string | null), disputeReason: opt(c.dispute_reason as string | null),
        }),
    ),
  };
}

// ── problems, card charges, cards, pay runs ──────────────────────────────────
export const problemToRow = (p: Problem): Row => ({
  id: p.id, kind: p.kind, order_id: p.orderId, vendor_order_id: p.vendorOrderId, property_id: p.propertyId, stage: p.stage, expected: p.expected, got: p.got, text: p.text,
  created_at: p.createdAt, due_by: p.dueBy, status: p.status, sorted_by: p.sortedBy ?? null, sorted_at: p.sortedAt ?? null, resolution: p.resolution ?? null,
});
export const rowToProblem = (r: Row): Problem =>
  clean({
    id: String(r.id), kind: r.kind as Problem["kind"], orderId: String(r.order_id), vendorOrderId: (r.vendor_order_id as string | null) ?? null, propertyId: String(r.property_id),
    stage: (r.stage as Problem["stage"]) ?? null, expected: num(r.expected), got: num(r.got), text: String(r.text), createdAt: ts(r.created_at)!, dueBy: ts(r.due_by)!,
    status: r.status as Problem["status"], sortedBy: opt(r.sorted_by as string | null), sortedAt: opt(ts(r.sorted_at)), resolution: opt(r.resolution as string | null),
  });

export const chargeToRow = (c: CardCharge): Row => ({
  id: c.id, property_id: c.propertyId, kind: c.kind, order_id: c.orderId ?? null, delivery_date: c.deliveryDate ?? null, week_of: c.weekOf ?? null,
  covers: c.covers ? JSON.stringify(c.covers) : null, service: c.service, gun_creek: c.gunCreek, freight: c.freight, card_fee: c.cardFee, amount: c.amount, status: c.status,
  attempts: c.attempts, last_attempt_at: c.lastAttemptAt, first_failed_at: c.firstFailedAt ?? null, card: c.card ?? null, processor_ref: c.processorRef ?? null, fail_reason: c.failReason ?? null,
  paid_at: c.paidAt ?? null, paid_ref: c.paidRef ?? null, paid_by: c.paidBy ?? null,
});
export const rowToCharge = (r: Row): CardCharge =>
  clean({
    id: String(r.id), propertyId: String(r.property_id), kind: r.kind as CardCharge["kind"], orderId: opt(r.order_id as string | null), deliveryDate: opt(day(r.delivery_date)),
    weekOf: opt(day(r.week_of)), covers: r.covers ? json(r.covers) : undefined, service: num(r.service)!, gunCreek: num(r.gun_creek)!, freight: num(r.freight)!, cardFee: num(r.card_fee)!,
    amount: num(r.amount)!, status: r.status as CardCharge["status"], attempts: num(r.attempts)!, lastAttemptAt: ts(r.last_attempt_at)!, firstFailedAt: opt(ts(r.first_failed_at)),
    card: opt(r.card as string | null), processorRef: opt(r.processor_ref as string | null), failReason: opt(r.fail_reason as string | null),
    paidAt: opt(ts(r.paid_at)), paidRef: opt(r.paid_ref as string | null), paidBy: opt(r.paid_by as string | null),
  });

export const cardToRow = (propertyId: string, c: CardOnFile): Row => ({ property_id: propertyId, brand: c.brand, last4: c.last4, token: c.token });
export const rowToCard = (r: Row): CardOnFile => ({ brand: String(r.brand), last4: String(r.last4), token: String(r.token) });

export function runToRows(r: PaymentRun): { run: Row; lines: Row[] } {
  return {
    run: { id: r.id, property_id: r.propertyId, month: r.month, pay_date: r.payDate, approved_at: r.approvedAt, approved_by: r.approvedBy, sent_at: r.sentAt ?? null, sent_by: r.sentBy ?? null, total: r.total },
    lines: r.lines.map((l) => ({
      run_id: r.id, vendor_id: l.vendorId, invoices: JSON.stringify(l.invoices), credits: JSON.stringify(l.credits), held: JSON.stringify(l.held), released: JSON.stringify(l.released),
      total: l.total, received_at: l.receivedAt ?? null, received_by: l.receivedBy ?? null,
    })),
  };
}
export function rowsToRun(run: Row, lines: Row[]): PaymentRun {
  return clean({
    id: String(run.id), propertyId: String(run.property_id), month: String(run.month), payDate: day(run.pay_date)!, approvedAt: ts(run.approved_at)!, approvedBy: String(run.approved_by),
    sentAt: opt(ts(run.sent_at)), sentBy: opt(run.sent_by as string | null), total: num(run.total)!,
    lines: lines.map(
      (l): PaymentLine =>
        clean({ vendorId: String(l.vendor_id), invoices: json(l.invoices), credits: json(l.credits), held: json(l.held), released: json(l.released), total: num(l.total)!, receivedAt: opt(ts(l.received_at)), receivedBy: opt(l.received_by as string | null) }),
    ),
  });
}

// ── catalog ──────────────────────────────────────────────────────────────────
const arr = (v: unknown): number[] | string[] => (Array.isArray(v) ? v : String(v ?? "").replace(/[{}]/g, "").split(",").filter(Boolean)) as number[] | string[];
export const rowToProperty = (r: Row): Property => ({
  id: String(r.id), name: String(r.name), kind: r.kind as Property["kind"], area: r.area as Property["area"], deliveryPoint: r.delivery_point as Property["deliveryPoint"],
  bargeDays: arr(r.barge_days).map(Number) as Property["bargeDays"], payDayOfMonth: num(r.pay_day_of_month) ?? 5, approver: String(r.approver ?? ""), backupApprover: String(r.backup_approver ?? ""), bank: String(r.bank ?? ""),
  ...(r.is_test ? { test: true } : {}),
  ...(r.phone ? { phone: String(r.phone) } : {}),
  ...(r.status === "pending" || r.status === "paused" ? { hold: r.status as Property["hold"] } : {}),
  ...(r.po_mode && r.po_mode !== "marketbvi" ? { po: { mode: r.po_mode as PoSetup["mode"], prefix: String(r.po_prefix ?? ""), start: num(r.po_start) ?? 1 } } : {}),
});
export const rowToVendor = (r: Row): Vendor => ({
  id: String(r.id), name: String(r.name), short: String(r.short), dropPoints: arr(r.drop_points).map(String) as Vendor["dropPoints"], deliveryDays: arr(r.delivery_days).map(Number) as Vendor["deliveryDays"],
  minimumOrder: num(r.minimum_order) ?? 0, phone: String(r.phone ?? ""), bankName: String(r.bank_name ?? ""), accountMasked: r.account_last4 ? `•••• ${r.account_last4}` : "",
  ...(r.is_test ? { test: true } : {}),
  ...(r.late_orders ? { lateOrders: true } : {}),
  ...(r.own_delivery_eta ? { ownDeliveryEta: String(r.own_delivery_eta) } : {}),
  ...(r.closed_on_holidays ? { closedOnHolidays: true } : {}),
  ...(r.customer_numbers && Object.keys(r.customer_numbers as object).length ? { customerNumbers: (typeof r.customer_numbers === "string" ? JSON.parse(r.customer_numbers) : r.customer_numbers) as Record<string, string> } : {}),
  ...(r.price_list_day != null ? { priceListDay: Number(r.price_list_day) as Vendor["deliveryDays"][number] } : {}),
  ...(r.order_email ? { orderEmail: String(r.order_email) } : {}),
  ...(r.two_person_confirm ? { twoPersonConfirm: true } : {}),
  ...(arr(r.order_cc).length ? { orderCc: arr(r.order_cc).map(String) } : {}),
});
export const rowToProduct = (r: Row): Product => ({
  id: String(r.id), vendorId: String(r.vendor_id), name: String(r.name), sku: String(r.sku), category: r.category as Product["category"], pack: String(r.pack), unit: String(r.unit),
  price: num(r.price)!, catchWeight: !!r.catch_weight, heavy: !!r.heavy, availability: r.availability as Product["availability"],
  ...(r.barcode ? { barcode: String(r.barcode) } : {}),
  ...(r.photo === "found" && r.photo_at ? { photo: String(new Date(r.photo_at as string).getTime()) } : {}),
  ...(r.removed_at ? { removed: true } : {}),
});
