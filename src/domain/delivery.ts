// Flow 4: from the vendor's shelf to the kitchen door. One box count, checked
// at every hand-over; any mismatch becomes an order desk Problem. Then the
// kitchen checks in line by line; problems become credit requests.
// Pure rules — no I/O.
import { pendingCount, lineToSend } from "./answers";
import { orderDay, formatDay, friendlyTime, tortolaInstant } from "./dates";
import { cents } from "./money";
import { paySettings, deliverySettings, plannerSettings } from "./settings";
import type { BoxCheckpoint, CheckIn, CheckInLine, CheckInReason, CreditRequest, PlannedShipment, Product, Stage, VendorOrder, VendorOrderStatus } from "./types";

type Route = PlannedShipment["route"];

/** The checkpoints each route goes through, in order. */
export function stagesFor(route: Route): Stage[] {
  if (route === "speedys_gun_creek") return ["packed", "dropped", "departed", "collected", "handed_over", "checked_in"];
  if (route === "vendor_delivers") return ["packed", "dropped", "checked_in"]; // the vendor hands over on Virgin Gorda itself
  return ["packed", "dropped", "departed", "checked_in"]; // Spanish Town collect, or barge to the property's dock
}

export function stageLabel(stage: Stage, route: Route): string {
  switch (stage) {
    case "packed":
      return "Packed";
    case "dropped":
      return route === "barge" ? "At Trellis Bay" : route === "vendor_delivers" ? "Delivered by the vendor" : "At Speedy's";
    case "departed":
      return route === "barge" ? "Barge left" : "On the ferry";
    case "collected":
      return "Spanish Town";
    case "handed_over":
      return "Gun Creek";
    case "checked_in":
      return route === "speedys_spanish_town" ? "Collected and checked in" : "Checked in";
  }
}

/** Short labels for the chain on a phone (6 cells across). */
export function stageShort(stage: Stage, route: Route): string {
  return { packed: "Packed", dropped: route === "vendor_delivers" ? "Delivered" : "Dropped", departed: route === "barge" ? "Barge" : "Ferry", collected: "Sp. Town", handed_over: "Gun Creek", checked_in: "Kitchen" }[stage];
}

/** Where the vendor leaves the boxes, in the vendor's words. */
export function dropPlace(vo: VendorOrder): string {
  if (vo.shipment.dropPoint === "vendor_virgin_gorda") return vo.shipment.arrivesAt === "Gun Creek" ? "Gun Creek (to the kitchen's boat)" : "the kitchen's door";
  return vo.shipment.dropPoint === "trellis_bay_barge" ? "Trellis Bay barge dock" : "Speedy's Road Town";
}

/** What the vendor writes on box `i` of `n`: order, kitchen, where it goes ("MB-9001 · Saba Rock · Gun Creek · 1 of 2"). */
export function boxLabel(vo: Pick<VendorOrder, "orderId" | "shipment">, propertyName: string, i: number, n: number): string {
  const to = vo.shipment.arrivesAt === "your dock" ? "the kitchen's dock" : vo.shipment.arrivesAt === "your door" ? "the kitchen's door" : vo.shipment.arrivesAt;
  return [vo.orderId, propertyName, to, `${i} of ${n}`].filter(Boolean).join(" · ");
}

/** Who records each stage. */
export const stageOwner: Record<Stage, string> = {
  packed: "Vendor",
  dropped: "Vendor",
  departed: "Order desk",
  collected: "Driver",
  handed_over: "Driver",
  checked_in: "Kitchen",
};

export function packedCount(vo: VendorOrder): number {
  return vo.boxesPacked ?? 0;
}

function checkpoint(vo: VendorOrder, stage: Stage): BoxCheckpoint | undefined {
  return vo.checkpoints.find((c) => c.stage === stage);
}

/**
 * Nothing to deliver: confirmed with 0 boxes and every change answered (e.g. every line out of stock).
 * Its chain is complete — no drop, no ferry, no check-in — so it never waits as a task anywhere.
 */
export function nothingToDeliver(vo: VendorOrder): boolean {
  // Not counted yet ("I'll count when I pack", 29/12) is not "nothing": the boxes are counted at the drop.
  return (vo.status === "confirmed" || vo.status === "confirmed_with_changes") && pendingCount(vo) === 0 && vo.boxesPacked === 0 && !vo.checkpoints.length;
}

/** The next stage to record, or null when the chain is complete. */
export function nextStage(vo: VendorOrder): Stage | null {
  if (vo.status === "sent" || vo.status === "removed" || nothingToDeliver(vo)) return null;
  for (const s of stagesFor(vo.shipment.route)) {
    if (s === "packed") continue;
    if (s === "checked_in") return vo.checkIn ? null : "checked_in";
    if (!checkpoint(vo, s)) return s;
  }
  return null;
}

/** Ready to drop: confirmed, every change answered, not dropped yet. */
export function canDrop(vo: VendorOrder): boolean {
  return (vo.status === "confirmed" || vo.status === "confirmed_with_changes") && pendingCount(vo) === 0 && nextStage(vo) === "dropped" && (vo.boxesPacked == null || packedCount(vo) > 0);
}

/** A drop can be recorded from the order day (the weekday before delivery), never days early. */
export const dropOpensAt = (vo: VendorOrder) => tortolaInstant(orderDay(vo.shipment.deliveryDate), plannerSettings.orderCutoff);
/** What the server enforces: never before the day before delivery (the vendor's screen keeps the 6 pm rule above). */
export const earliestDrop = (vo: VendorOrder) => tortolaInstant(orderDay(vo.shipment.deliveryDate), "00:00");

export interface ChainStep {
  stage: Stage;
  label: string;
  short: string;
  count: number | null;
  /** null = not reached yet */
  ok: boolean | null;
  at?: string;
  by?: string;
  receiver?: string;
}

/** The chain as shown everywhere: green when the count matches packed, coral "n of N" when not. */
export function chain(vo: VendorOrder): ChainStep[] {
  const packed = packedCount(vo);
  return stagesFor(vo.shipment.route).map((stage) => ({ ...chainStep(vo, stage, packed), short: stageShort(stage, vo.shipment.route) }));
}

function chainStep(vo: VendorOrder, stage: Stage, packed: number): Omit<ChainStep, "short"> {
  {
    if (stage === "packed") {
      return { stage, label: stageLabel(stage, vo.shipment.route), count: vo.boxesPacked, ok: vo.boxesPacked === null ? null : true, at: vo.confirmedAt ?? undefined, by: vo.confirmedBy ?? undefined };
    }
    if (stage === "checked_in") {
      const c = vo.checkIn;
      return { stage, label: stageLabel(stage, vo.shipment.route), count: c ? c.boxes : null, ok: c ? c.boxes === packed : null, at: c?.at, by: c?.signedBy };
    }
    const cp = checkpoint(vo, stage);
    return { stage, label: stageLabel(stage, vo.shipment.route), count: cp?.count ?? null, ok: cp ? cp.count === packed : null, at: cp?.at, by: cp?.by, receiver: cp?.receiver };
  }
}

const statusAfter: Partial<Record<Stage, VendorOrderStatus>> = {
  dropped: "dropped",
  departed: "in_transit",
  collected: "in_transit",
  handed_over: "handed_over",
};

export function validateCount(count: number): string | null {
  if (!Number.isInteger(count) || count < 0 || count > 999) return "Count the boxes";
  return null;
}

/** The count at the last step recorded (packed if none yet). */
export function lastCount(vo: VendorOrder): number {
  return [...vo.checkpoints].reverse()[0]?.count ?? packedCount(vo);
}

/**
 * Record the next checkpoint. Throws if it isn't the next stage or the count is invalid.
 * mismatch = the count changed from the previous step (a new Problem). A box already
 * missing earlier keeps the chain coral but isn't raised again at every later step.
 */
export function recordCheckpoint(vo: VendorOrder, cp: BoxCheckpoint): { vo: VendorOrder; mismatch: boolean } {
  if (cp.stage === "checked_in" || cp.stage === "packed") throw new Error("Use check-in / confirmation for this stage");
  const next = nextStage(vo);
  if (next !== cp.stage) throw new Error(next ? `Next step is ${stageLabel(next, vo.shipment.route)}` : "This delivery is complete");
  if (cp.stage === "dropped" && !canDrop(vo))
    throw new Error(pendingCount(vo) > 0 ? `${vo.id}: the kitchen still has changes to answer` : packedCount(vo) === 0 ? `${vo.id}: no boxes packed` : `${vo.id} isn't confirmed yet`);
  const err = validateCount(cp.count);
  if (err) throw new Error(err);
  return {
    vo: { ...vo, checkpoints: [...vo.checkpoints, cp], status: statusAfter[cp.stage] ?? vo.status },
    mismatch: cp.count !== lastCount(vo),
  };
}

/** When the boxes reach the kitchen side: hand-over at Gun Creek, else the planned arrival once on its way. */
export function arrivedAt(vo: VendorOrder): Date | null {
  const ho = checkpoint(vo, "handed_over");
  if (ho) return new Date(ho.at);
  if (vo.shipment.route === "vendor_delivers") {
    const d = checkpoint(vo, "dropped");
    return d ? new Date(d.at) : null;
  }
  if (vo.shipment.route !== "speedys_gun_creek" && checkpoint(vo, "departed")) return tortolaInstant(vo.shipment.deliveryDate, vo.shipment.eta);
  return null;
}

export function readyToCheckIn(vo: VendorOrder): boolean {
  return nextStage(vo) === "checked_in";
}

const HOUR = 3600_000;
export function checkInReminderDue(vo: VendorOrder, now: Date, s = deliverySettings): boolean {
  const a = arrivedAt(vo);
  return !!a && readyToCheckIn(vo) && now.getTime() >= a.getTime() + s.checkInReminderHours * HOUR;
}
export function autoAcceptDue(vo: VendorOrder, now: Date, s = deliverySettings): boolean {
  const a = arrivedAt(vo);
  return !!a && readyToCheckIn(vo) && now.getTime() >= a.getTime() + s.autoAcceptHours * HOUR;
}

export const reasonLabel: Record<CheckInReason, string> = {
  short: "Short",
  damaged: "Damaged",
  wrong_item: "Wrong item",
  expired: "Expired",
  too_warm: "Too warm",
  not_received: "Invoiced, not received",
  poor_quality: "Poor quality",
};

export interface CheckInInput {
  boxes: number;
  tempF?: number;
  signedBy: string;
  lines: CheckInLine[];
  /** When the kitchen actually checked in, if it was saved on the phone with no signal and sent later. */
  offlineAt?: string;
}

/**
 * When a check-in counts from. Normally now. A check-in saved with no signal keeps the time it was
 * done, if that time is believable: not in the future, not before the boxes were last counted,
 * and not more than the auto-accept window ago. Otherwise now.
 */
export function checkInTime(vo: VendorOrder, offlineAt: string | undefined, now: Date, s = deliverySettings): { at: string; offline: boolean } {
  const nowIso = now.toISOString();
  if (!offlineAt) return { at: nowIso, offline: false };
  const t = Date.parse(offlineAt);
  if (Number.isNaN(t)) return { at: nowIso, offline: false };
  const last = [...vo.checkpoints].reverse()[0];
  const earliest = Math.max(last ? Date.parse(last.at) : 0, now.getTime() - s.autoAcceptHours * HOUR);
  if (t > now.getTime() + 5 * 60_000 || t < earliest) return { at: nowIso, offline: false };
  return { at: new Date(Math.min(t, now.getTime())).toISOString(), offline: true };
}

/** Lines the kitchen checks: everything actually sent (qty > 0). */
export function linesToCheck(vo: VendorOrder) {
  return vo.lines.map((l) => ({ line: l, send: lineToSend(l) })).filter((x) => x.send.qty > 0);
}

export function validateCheckIn(vo: VendorOrder, input: CheckInInput): string[] {
  const errors: string[] = [];
  if (!readyToCheckIn(vo)) errors.push("This delivery isn't ready to check in");
  const e = validateCount(input.boxes);
  if (e) errors.push(e);
  if (!input.signedBy.trim()) errors.push("Sign with your name");
  for (const { line, send } of linesToCheck(vo)) {
    const r = input.lines.find((x) => x.lineId === line.id);
    if (!r) {
      errors.push(`${send.name}: OK or problem?`);
      continue;
    }
    if (r.result === "problem") {
      if (!r.reason) errors.push(`${send.name}: what's wrong?`);
      if (!(r.qty && r.qty > 0) || r.qty > send.qty) errors.push(`${send.name}: how many (up to ${send.qty} ${send.unit})?`);
      if (r.reason && r.reason !== "short" && !r.photo) errors.push(`${send.name}: add a photo`);
    }
  }
  return errors;
}

/** Apply a check-in: records the count, the lines and a credit request per problem line. */
export function applyCheckIn(vo: VendorOrder, input: CheckInInput, by: string, at: string, opts: { auto?: boolean } = {}): VendorOrder {
  const errors = validateCheckIn(vo, input);
  if (errors.length) throw new Error(errors.join(". "));
  const checkIn: CheckIn = { at, by, signedBy: input.signedBy.trim(), boxes: input.boxes, tempF: input.tempF, lines: input.lines, auto: opts.auto };
  const credits: CreditRequest[] = input.lines
    .filter((l) => l.result === "problem")
    .map((l, i) => {
      const line = vo.lines.find((x) => x.id === l.lineId)!;
      const send = lineToSend(line);
      return {
        id: `${vo.id}-C${vo.credits.length + i + 1}`,
        lineId: l.lineId,
        reason: l.reason!,
        qty: l.qty!,
        amount: cents(l.qty! * send.price),
        note: l.note,
        photo: l.photo,
        status: "requested",
        requestedAt: at,
      };
    });
  return { ...vo, checkIn, credits: [...vo.credits, ...credits], status: "checked_in" };
}

/** The 48 h rule: accept everything as delivered, with the last count in the chain. */
export function autoAcceptInput(vo: VendorOrder): CheckInInput {
  return {
    boxes: lastCount(vo),
    signedBy: "Accepted automatically after 48 h",
    lines: linesToCheck(vo).map(({ line }) => ({ lineId: line.id, result: "ok" as const })),
  };
}

export function answerCredit(vo: VendorOrder, creditId: string, decision: "approved" | "disputed", by: string, at: string, disputeReason?: string): VendorOrder {
  const c = vo.credits.find((x) => x.id === creditId);
  if (!c) throw new Error("Credit not found");
  if (c.status !== "requested") throw new Error("Already answered");
  if (Date.parse(at) > Date.parse(creditAnswerBy(c))) throw new Error("The 48 hours to answer have passed — the order desk is deciding this credit");
  if (decision === "disputed" && !disputeReason?.trim()) throw new Error("Say why you dispute it");
  return {
    ...vo,
    credits: vo.credits.map((x) => (x.id === creditId ? { ...x, status: decision, decidedAt: at, decidedBy: by, disputeReason: disputeReason?.trim() } : x)),
  };
}

/** The vendor answers a credit request within 48 h; after that only the order desk decides (founder, 4/12). */
export const creditAnswerBy = (c: CreditRequest, s = paySettings) => new Date(Date.parse(c.requestedAt) + s.vendorCreditAnswerHours * HOUR).toISOString();

/** Who decided a credit, in words the vendor and kitchen read. */
export function creditStatusText(c: CreditRequest, now: Date): { text: string; tone: "mango" | "palm" | "coral" | "grey" } {
  const late = now.getTime() > Date.parse(creditAnswerBy(c));
  const byDesk = c.status === "rejected" || (c.status === "approved" && (!!c.disputeReason || (!!c.decidedAt && Date.parse(c.decidedAt) > Date.parse(creditAnswerBy(c)))));
  if (c.status === "requested") return late ? { text: "Order desk deciding", tone: "grey" } : { text: "To answer", tone: "mango" };
  if (c.status === "disputed") return { text: "Disputed — order desk deciding", tone: "coral" };
  if (c.status === "rejected") return { text: "Order desk: no credit, paid in full", tone: "grey" };
  return { text: byDesk ? "Order desk approved" : "Approved", tone: "palm" };
}

export const creditTotal = (vo: VendorOrder, status?: CreditRequest["status"]) =>
  cents(vo.credits.filter((c) => !status || c.status === status).reduce((n, c) => n + c.amount, 0));

/** Cold lines → ask for a cooler temperature at check-in. */
export function hasColdLines(vo: VendorOrder, products: Product[]): boolean {
  return vo.lines.some((l) => {
    const p = products.find((x) => x.id === l.productId);
    return !!p && deliverySettings.coldCategories.includes(p.category);
  });
}

/** ETA text for the property's boat captain (SMS later; "Copy for WhatsApp" now). */
export function etaMessage(propertyName: string, vos: VendorOrder[]): string {
  const boxes = vos.reduce((n, v) => n + ([...v.checkpoints].reverse()[0]?.count ?? packedCount(v)), 0);
  const sh = vos[0].shipment;
  const how = sh.route === "barge" ? "on the Trellis Bay barge" : `on Speedy's ${friendlyTime(sh.sailing ?? "")} sailing`;
  const orders = [...new Set(vos.map((v) => v.orderId))].join(", ");
  return `MarketBVI: ${boxes} box${boxes === 1 ? "" : "es"} for ${propertyName} ${how}, ${formatDay(sh.deliveryDate)}. At ${sh.arrivesAt} around ${friendlyTime(sh.eta)}. Orders ${orders}.`;
}
