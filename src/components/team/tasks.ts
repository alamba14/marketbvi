// Order desk tasks (design B v8–v10): one list of everything the team has to do,
// with a priority, a time limit and the steps to fix it when something doesn't work.
// Built from the same data as every other screen; actions call MarketRepo.
import { answerDeadline, pendingCount, ruleName } from "@/domain/answers";
import { addDays, formatDay, friendlyTime, todayISO, tortolaInstant } from "@/domain/dates";
import { arrivedAt, nextStage, readyToCheckIn } from "@/domain/delivery";
import { usd } from "@/domain/money";
import { routeLabel } from "@/domain/planner";
import { barge, deliverySettings, paySettings, plannedSailings, plannerSettings, speedys } from "@/domain/settings";
import { payDateFor, runStatus, statementsFor } from "@/domain/settle";
import type { CardCharge, Order, PaymentRun, Problem, Property, Vendor, VendorOrder } from "@/domain/types";

export type Kind = "confirm" | "answer" | "drops" | "ferry" | "barge" | "collect" | "handover" | "count" | "noboat" | "checkin" | "credit" | "decide" | "card" | "pay";
export type Block = "confirm" | "answer" | "drops" | "ferry" | "spanish" | "gun" | "checkin" | "problems" | "pay";
export type Priority = 1 | 2 | 3;

export interface Task {
  k: string;
  kind: Kind;
  block: Block;
  due: Date | null;
  title: string;
  sub: string;
  vos: VendorOrder[];
  orderIds: string[];
  vendorId?: string;
  propertyId?: string;
  deliveryDate?: string;
  problem?: Problem;
  credit?: { vo: VendorOrder; id: string; amount: number };
  charge?: CardCharge;
  pay?: { property: Property; month: string; total: number };
  /** A vendor kitchens owe money to, with no bank details: pay day can't be approved until it's added. */
  noBank?: Vendor;
}

export const PRI: Record<Kind, Priority> = {
  confirm: 1, answer: 1, drops: 1, ferry: 1, barge: 1, collect: 1, handover: 1, noboat: 1,
  count: 2, checkin: 2, card: 2,
  credit: 3, decide: 3, pay: 3,
};
export const PRIN: Record<Priority, string> = { 1: "Urgent", 2: "Today", 3: "This week" };

export const BLOCKS: [Block, string, string][] = [
  ["confirm", "Vendor confirmations", `by ${friendlyTime(plannerSettings.vendorConfirmBy)}`],
  ["answer", "Chefs answer changes", `by ${friendlyTime(plannerSettings.changesAnswerBy)}`],
  ["drops", "Morning drops", `by ${friendlyTime(speedys.normal.dropBy)}`],
  ["ferry", "Departures", `${speedys.normal.sails} ferry, barges`],
  ["spanish", "Spanish Town pickup", `about ${speedys.normal.spanishTown}`],
  ["gun", "Gun Creek hand-overs", `${speedys.normal.gunCreek}, wait ${deliverySettings.gunCreekWaitMinutes} min`],
  ["checkin", "Kitchens to check in", "after the hand-over"],
  ["problems", "Problems to fix", `within ${deliverySettings.problemFixHours} h`],
  ["pay", "Pay day", "approve by noon"],
];

export interface TeamData {
  vos: VendorOrder[];
  orders: Order[];
  vendors: Vendor[];
  props: Property[];
  problems: Problem[];
  charges: CardCharge[];
  runs: PaymentRun[];
  now: Date;
}

const plural = (n: number, w: string, ws = w + "s") => `${n} ${n === 1 ? w : ws}`;
const short = (n: string) => n.replace("Rosewood ", "");

export function buildTasks(d: TeamData): Task[] {
  const T: Task[] = [];
  const vName = (id: string) => d.vendors.find((v) => v.id === id)?.name ?? id;
  const pName = (id: string) => short(d.props.find((p) => p.id === id)?.name ?? id);
  const live = d.vos.filter((v) => v.status !== "removed");
  const today = todayISO(d.now);
  const group = <K extends string>(xs: VendorOrder[], key: (v: VendorOrder) => K) => {
    const m = new Map<K, VendorOrder[]>();
    for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
    return m;
  };
  const orderIds = (xs: VendorOrder[]) => [...new Set(xs.map((v) => v.orderId))];
  const forWho = (xs: VendorOrder[]) => [...new Set(xs.map((v) => pName(v.propertyId)))].join(", ");
  const boxes = (xs: VendorOrder[]) => xs.reduce((n, v) => n + (v.boxesPacked ?? v.shipment.estBoxes), 0);

  // 1. Vendors not confirmed: one task per vendor
  for (const [vid, xs] of group(live.filter((v) => v.status === "sent"), (v) => v.vendorId)) {
    const first = [...xs].sort((a, b) => a.shipment.deliveryDate.localeCompare(b.shipment.deliveryDate))[0];
    T.push({
      k: `conf-${vid}`, kind: "confirm", block: "confirm", vendorId: vid, vos: xs, orderIds: orderIds(xs),
      due: new Date(first.confirmBy),
      title: `${vName(vid)} hasn't confirmed`,
      sub: xs.map((v) => `${v.orderId} for ${pName(v.propertyId)}`).join(", "),
    });
  }
  // 2. Changes not answered: one per order
  for (const [oid, xs] of group(live.filter((v) => pendingCount(v) > 0), (v) => v.orderId)) {
    const n = xs.reduce((s, v) => s + pendingCount(v), 0);
    T.push({
      k: `ans-${oid}`, kind: "answer", block: "answer", vos: xs, orderIds: [oid], propertyId: xs[0].propertyId,
      due: answerDeadline(xs[0]),
      title: `${pName(xs[0].propertyId)} hasn't answered ${plural(n, "change")}`,
      sub: `${[...new Set(xs.map((v) => vName(v.vendorId)))].join(", ")}, ${oid}`,
    });
  }
  // 3. Drops expected today or tomorrow, by drop point
  const soon = (v: VendorOrder) => v.shipment.deliveryDate <= addDays(today, 1);
  // Grouped by the shipment's own drop time and sailing: a shipment moved to a later sailing isn't late for the 10:40.
  for (const [key, xs] of group(live.filter((v) => v.status !== "sent" && nextStage(v) === "dropped" && soon(v)), (v) => `${v.shipment.deliveryDate}|${v.shipment.route === "barge" ? "barge" : "speedys"}|${v.shipment.dropBy ?? ""}|${v.shipment.sailing ?? ""}|${v.shipment.dropPoint}`)) {
    const [date, where, dropBy, sailing, dropPoint] = key.split("|");
    const isBarge = where === "barge";
    const own = dropPoint === "vendor_virgin_gorda";
    const at = own ? "Virgin Gorda (vendor delivers)" : isBarge || dropPoint === "trellis_bay_barge" ? "Trellis Bay" : "Speedy's, Road Town";
    T.push({
      k: `drop-${key}`, kind: "drops", block: "drops", vos: xs, orderIds: orderIds(xs), deliveryDate: date,
      due: tortolaInstant(date, dropBy || (isBarge ? barge.dropBy : speedys.normal.dropBy)),
      title: `Waiting for ${plural(xs.length, "drop")} at ${at}`,
      sub: `${own ? `The vendor brings it around ${friendlyTime(dropBy)}` : isBarge ? "For the barge" : `For the ${friendlyTime(sailing || speedys.normal.sails)} sailing`}. Clears by itself as each vendor marks the drop`,
    });
  }
  // 4. Departures: Speedy's sailing per day, barge per property
  for (const [key, xs] of group(live.filter((v) => v.shipment.route !== "barge" && nextStage(v) === "departed"), (v) => `${v.shipment.deliveryDate}|${v.shipment.sailing ?? speedys.normal.sails}`)) {
    const [date, sails] = key.split("|");
    T.push({
      k: `ferry-${key}`, kind: "ferry", block: "ferry", vos: xs, orderIds: orderIds(xs), deliveryDate: date,
      due: tortolaInstant(date, sails),
      title: `Speedy's ${ft(sails)} from ${sails === plannedSailings.backupTrellisBay.sails ? "Trellis Bay" : "Road Town"}: check the receipt and send ETAs`,
      sub: `${plural(xs.length, "drop")}, ${plural(boxes(xs), "box", "boxes")} on board`,
    });
  }
  for (const [key, xs] of group(live.filter((v) => v.shipment.route === "barge" && nextStage(v) === "departed"), (v) => `${v.shipment.deliveryDate}|${v.propertyId}`)) {
    const [date, pid] = key.split("|");
    T.push({
      k: `barge-${key}`, kind: "barge", block: "ferry", vos: xs, orderIds: orderIds(xs), deliveryDate: date, propertyId: pid,
      due: tortolaInstant(date, barge.departs),
      title: `Barge to ${pName(pid)}: confirm the loaded count and send ETA`,
      sub: `${plural(boxes(xs), "box", "boxes")} at Trellis Bay`,
    });
  }
  // 5. Spanish Town pickup
  for (const [date, xs] of group(live.filter((v) => nextStage(v) === "collected"), (v) => v.shipment.deliveryDate)) {
    T.push({
      k: `spanish-${date}`, kind: "collect", block: "spanish", vos: xs, orderIds: orderIds(xs), deliveryDate: date,
      due: tortolaInstant(date, speedys.normal.spanishTown),
      title: `Collect at Spanish Town off the ${speedys.normal.sails} ferry`,
      sub: `${plural(boxes(xs), "box", "boxes")} for ${forWho(xs)}`,
    });
  }
  // 6. Gun Creek hand-overs: one per order
  for (const [oid, xs] of group(live.filter((v) => nextStage(v) === "handed_over"), (v) => v.orderId)) {
    const date = xs[0].shipment.deliveryDate;
    T.push({
      k: `gun-${oid}`, kind: "handover", block: "gun", vos: xs, orderIds: [oid], deliveryDate: date, propertyId: xs[0].propertyId,
      due: tortolaInstant(date, xs[0].shipment.eta || speedys.normal.gunCreek),
      title: `Hand over to the ${pName(xs[0].propertyId)} boat`,
      sub: `${plural(boxes(xs), "box", "boxes")}, ${oid}. Driver waits ${deliverySettings.gunCreekWaitMinutes} min`,
    });
  }
  // 7. Problems
  for (const p of d.problems.filter((x) => x.status === "open")) {
    const vo = d.vos.find((v) => v.id === p.vendorOrderId);
    T.push({
      k: `prob-${p.id}`, kind: p.kind === "no_boat" ? "noboat" : "count", block: "problems", problem: p, vos: vo ? [vo] : [], orderIds: [p.orderId], propertyId: p.propertyId, vendorId: vo?.vendorId,
      due: new Date(p.dueBy),
      title: p.kind === "no_boat" ? `No boat at Gun Creek for ${pName(p.propertyId)}` : `Box count off: ${p.text}`,
      sub: `${p.orderId}, ${pName(p.propertyId)}${p.kind === "no_boat" ? ". Call the property now" : ""}`,
    });
  }
  for (const [oid, xs] of group(live.filter(readyToCheckIn), (v) => v.orderId)) {
    const at = arrivedAt(xs[0]);
    T.push({
      k: `ci-${oid}`, kind: "checkin", block: "checkin", vos: xs, orderIds: [oid], propertyId: xs[0].propertyId,
      due: at ? new Date(at.getTime() + deliverySettings.checkInReminderHours * 3600_000) : null,
      title: `${pName(xs[0].propertyId)} hasn't checked in`,
      sub: `${oid} arrived. Remind after ${deliverySettings.checkInReminderHours} hours; accepted by itself after ${deliverySettings.autoAcceptHours} h`,
    });
  }
  for (const vo of d.vos) {
    for (const c of vo.credits) {
      const answerBy = new Date(Date.parse(c.requestedAt) + paySettings.vendorCreditAnswerHours * 3600_000);
      const line = vo.lines.find((l) => l.id === c.lineId)?.name ?? "";
      if (c.status === "requested" && d.now < answerBy)
        T.push({
          k: `cr-${c.id}`, kind: "credit", block: "problems", vos: [vo], orderIds: [vo.orderId], vendorId: vo.vendorId, propertyId: vo.propertyId, credit: { vo, id: c.id, amount: c.amount }, due: answerBy,
          title: `${vName(vo.vendorId)} hasn't answered a credit`,
          sub: `${usd(c.amount)}, ${c.qty} × ${line}, ${pName(vo.propertyId)}`,
        });
      else if (c.status === "disputed" || c.status === "requested")
        T.push({
          k: `dc-${c.id}`, kind: "decide", block: "problems", vos: [vo], orderIds: [vo.orderId], vendorId: vo.vendorId, propertyId: vo.propertyId, credit: { vo, id: c.id, amount: c.amount }, due: null,
          title: c.status === "disputed" ? `${vName(vo.vendorId)} disputed a credit: decide it` : `${vName(vo.vendorId)} didn't answer a credit in 48 h: decide it`,
          sub: `${usd(c.amount)}, ${c.qty} × ${line}, ${pName(vo.propertyId)}${c.disputeReason ? `. “${c.disputeReason}”` : ""}`,
        });
    }
  }
  for (const c of d.charges.filter((x) => x.status === "failed")) {
    T.push({
      k: `card-${c.id}`, kind: "card", block: "problems", vos: [], orderIds: c.orderId ? [c.orderId] : [], propertyId: c.propertyId, charge: c, due: null,
      title: `${pName(c.propertyId)}: card charge failed`,
      sub: `${usd(c.amount)} on ${c.card}. Retries every ${paySettings.retryFailedChargeHours} h; orders pause after ${paySettings.pauseOrdersAfterFailedDays} days`,
    });
  }
  // 8. Pay day: statements waiting for approval
  const months = [...new Set(d.vos.filter((v) => v.status === "checked_in").map((v) => `${v.propertyId}|${v.shipment.deliveryDate.slice(0, 7)}`))];
  for (const key of months) {
    const [pid, month] = key.split("|");
    const property = d.props.find((p) => p.id === pid);
    if (!property) continue;
    const run = d.runs.find((r) => r.propertyId === pid && r.month === month);
    const st = runStatus(property, month, run, today);
    if (st !== "preview" && st !== "due" && st !== "late") continue;
    const total = statementsFor(property, month, d.vendors, d.vos, d.runs.filter((r) => r.propertyId === pid && r.month !== month)).reduce((n, s) => n + s.toPay, 0);
    T.push({
      k: `pay-${key}`, kind: "pay", block: "pay", vos: [], orderIds: d.orders.filter((o) => o.propertyId === pid).map((o) => o.id), propertyId: pid, pay: { property, month, total },
      due: tortolaInstant(payDateFor(property, month), "12:00"),
      title: `${pName(pid)}: approve ${usd(total)}`,
      sub: `Approver ${property.approver}, backup ${property.backupApprover}`,
    });
  }
  // 9. Vendors owed money with no bank details: pay day can't pay them, so add the bank before it.
  for (const v of d.vendors.filter((x) => !x.bankName || !x.accountMasked)) {
    const owed = d.vos.filter((x) => x.vendorId === v.id && x.status !== "removed" && !d.runs.some((r) => r.propertyId === x.propertyId && r.month === x.shipment.deliveryDate.slice(0, 7)));
    if (!owed.length) continue;
    const kitchens = [...new Set(owed.map((x) => pName(x.propertyId)))];
    const firstPay = owed
      .map((x) => d.props.find((p) => p.id === x.propertyId))
      .filter((p): p is Property => !!p)
      .map((p) => payDateFor(p, owed.find((x) => x.propertyId === p.id)!.shipment.deliveryDate.slice(0, 7)))
      .sort()[0];
    T.push({
      k: `nobank-${v.id}`, kind: "pay", block: "pay", vos: [], orderIds: [...new Set(owed.map((x) => x.orderId))], vendorId: v.id, noBank: v,
      due: firstPay ? tortolaInstant(addDays(firstPay, -2), "12:00") : null,
      title: `${v.name} has no bank details`,
      sub: `${kitchens.join(", ")} can't approve pay day until they're added`,
    });
  }
  return T;
}

export type DueState = "late" | "now" | "later";
export function dueInfo(due: Date | null, now: Date): { st: DueState; txt: string } {
  if (!due) return { st: "now", txt: "Open" };
  const diff = due.getTime() - now.getTime();
  const iso = todayISO(due);
  const today = todayISO(now);
  const day = iso === today ? "" : iso === addDays(today, 1) ? "tomorrow " : iso === addDays(today, -1) ? "yesterday " : formatDay(iso).split(" ")[0].slice(0, 3) + " ";
  const t = friendlyTimeOf(due);
  if (diff < 0) return { st: "late", txt: `Late, was due ${day}${t}` };
  if (diff < 3 * 3600_000) return { st: "now", txt: `Due ${t}` };
  return { st: "later", txt: `Due ${day}${t}` };
}

export function friendlyTimeOf(d: Date): string {
  const l = new Date(d.getTime() - 4 * 3600_000);
  return friendlyTime(`${l.getUTCHours()}:${String(l.getUTCMinutes()).padStart(2, "0")}`);
}

/** "in 2 h 5 min" / "40 min late" */
export function rel(due: Date, now: Date): string {
  const m = Math.round((due.getTime() - now.getTime()) / 60000);
  const a = Math.abs(m);
  const t = a < 60 ? `${a} min` : a < 48 * 60 ? `${Math.floor(a / 60)} h${a % 60 ? ` ${a % 60} min` : ""}` : `${Math.round(a / 1440)} days`;
  return m < 0 ? `${t} late` : `in ${t}`;
}

/** A task's priority; pay approval on its own pay day is urgent, not "this week". */
export const priOf = (t: Task, now: Date): Priority => (t.kind === "pay" && t.due && todayISO(t.due) === todayISO(now) ? 1 : PRI[t.kind]);

/** Do next = late first, then priority, then due time. */
export function sortTasks(ts: Task[], now: Date): Task[] {
  const rank = { late: 0, now: 1, later: 2 };
  return [...ts].sort(
    (a, b) =>
      (dueInfo(a.due, now).st === "late" ? 0 : 1) - (dueInfo(b.due, now).st === "late" ? 0 : 1) ||
      priOf(a, now) - priOf(b, now) ||
      rank[dueInfo(a.due, now).st] - rank[dueInfo(b.due, now).st] ||
      (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity),
  );
}

// ── The playbook: time limit, what happens if it's missed, and the fix steps ──
export type FixAction = "nextDay" | "viaRt2" | "viaTb" | "bargeToSp" | "confirmByPhone" | "riskChef" | "remindChef" | "answerWithChef" | "rule" | "backupTaxi" | "noBoat" | "newTime" | "leaveSp" | "recount" | "missingChef" | "sorted" | "remindKitchen" | "remindCredit" | "creditOk" | "remindPay" | "payLate";
export interface Step {
  w: string;
  txt: string;
  b?: string;
  f?: FixAction;
  call?: boolean;
  /** Needs new order logic before it gets a button. */
  soon?: boolean;
}
export interface Play {
  limit: string;
  miss: string;
  steps: Step[];
}

const ft = friendlyTime;
export function play(kind: Kind): Play {
  const s = speedys.normal;
  switch (kind) {
    case "confirm":
      return { limit: `Vendor confirms by ${ft(plannerSettings.vendorConfirmBy)}`, miss: "The vendor may not pack, and the chef only finds out at delivery.", steps: [
        { w: ft(plannerSettings.orderDeskCallAt), txt: "Call the vendor. If they confirm on the phone, tap Confirmed by phone.", b: "Confirmed by phone", f: "confirmByPhone", call: true },
        { w: "8:45 pm", txt: "Still nothing: tell the chef these items are at risk, so the kitchen can plan around them.", b: "Tell the chef", f: "riskChef" },
        { w: ft(plannerSettings.chefCallAt), txt: `No answer by ${ft(plannerSettings.chefCallAt)}: move this vendor's part to the day after. The chef can still buy it from a vendor that takes late additions until ${ft(plannerSettings.lateOrdersUntil)}.`, b: "Move to the day after", f: "nextDay" },
      ] };
    case "answer":
      return { limit: `Chef answers by ${ft(plannerSettings.changesAnswerBy)}`, miss: "Vendors start packing in the morning without an answer.", steps: [
        { w: "Now", txt: "Send the chef a reminder in the app.", b: "Remind the chef", f: "remindChef" },
        { w: ft(plannerSettings.chefCallAt), txt: "Call the kitchen and go through the changes together.", b: "Answer with the chef", f: "answerWithChef" },
        { w: ft(plannerSettings.changesAnswerBy), txt: "No answer: apply the rule. Available items go, swaps and price rises are declined, a new day is accepted.", b: `Apply the ${ruleName()}`, f: "rule" },
      ] };
    case "drops":
      return { limit: `Drop at Speedy's, Road Town by ${ft(s.dropBy)} for the ${ft(s.sails)} sailing (Trellis Bay by ${ft(barge.dropBy)} for the barge)`, miss: `Boxes miss the sailing. The next one is ${ft(plannedSailings.backupRoadTown.sails)}, Gun Creek about 2:35.`, steps: [
        { w: "9:45", txt: "Call every vendor who hasn't marked the drop (numbers above).", call: true },
        { w: "10:15", txt: `Vendor can't make the ${s.sails}: move their boxes to the ${ft(plannedSailings.backupRoadTown.sails)} sailing. Each property gets the new time.`, b: `Move to the ${ft(plannedSailings.backupRoadTown.sails)} sailing`, f: "viaRt2" },
        { w: "Later", txt: "Vendor can't come today: move their part to the next delivery day and tell the chef.", b: "Move to next day", f: "nextDay" },
      ] };
    case "ferry":
      return { limit: `Sails ${s.sails} from Road Town`, miss: "Boxes wait for the next sailing and boats wait at Gun Creek.", steps: [
        { w: "Before it sails", txt: "Count each drop against Speedy's receipt. A different number goes to Problems by itself." },
        { w: "Sailing cancelled", txt: `A runner takes the boxes to Speedy's, Trellis Bay for the ${ft(plannedSailings.backupTrellisBay.sails)} sailing. Gun Creek becomes about 2:00 pm.`, b: `Switch to Trellis Bay ${ft(plannedSailings.backupTrellisBay.sails)}`, f: "viaTb" },
        { w: "Ferry full or cargo refused", txt: `Ask the clerk to put the boxes on the ${ft(plannedSailings.backupRoadTown.sails)} sailing. Gun Creek becomes about 2:35.`, b: `Switch to the ${ft(plannedSailings.backupRoadTown.sails)} sailing`, f: "viaRt2" },
        { w: "After switching", txt: "Every property on board gets the new time. Call any boat that was already on its way." },
      ] };
    case "barge":
      return { limit: `Leaves Trellis Bay about ${barge.departs}`, miss: "The property gets nothing until the next barge day.", steps: [
        { w: "10:30", txt: "Call the barge receiver to check it's running." },
        { w: "Not running", txt: "8 boxes or fewer: send them on Speedy's 1:00 pm from Trellis Bay to Gun Creek. Gun Creek charge applies.", b: "Send on Speedy's instead", f: "bargeToSp" },
        { w: "Too big", txt: "Move to the next barge day and tell the chef.", b: "Move to the day after", f: "nextDay" },
      ] };
    case "collect":
      return { limit: `Off the ferry at Spanish Town about ${s.spanishTown}`, miss: "Chilled and frozen boxes sit in the heat on the dock.", steps: [
        { w: s.spanishTown, txt: "Driver not there: call them. Ask Speedy's, Spanish Town to keep the boxes in the shade." },
        { w: "11:30", txt: "Still not there: send the backup taxi.", b: "Send the backup taxi", f: "backupTaxi" },
        { w: "Boxes missing", txt: "Save the real count. It goes to Problems and we trace the box with Speedy's, Road Town." },
      ] };
    case "handover":
    case "noboat":
      return { limit: `At Gun Creek ${s.gunCreek}, driver waits ${deliverySettings.gunCreekWaitMinutes} min`, miss: "Food stays in the van and the kitchen may run short for service.", steps: [
        { w: s.gunCreek, txt: "No boat: call the property.", b: "No boat yet", f: "noBoat" },
        { w: "12:15", txt: "Still no boat: agree a new time. Boxes stay in the van cooler with fresh ice.", b: "New time in 1 hour", f: "newTime" },
        { w: "Still nothing", txt: "Take the boxes back to Speedy's, Spanish Town for the property to collect, and tell the chef.", b: "Leave for collection", f: "leaveSp" },
        { w: "Warm or damaged", txt: "Hand over anyway, add a photo and a note, then ask the vendor for a credit." },
      ] };
    case "count":
      return { limit: `Fix within ${deliverySettings.problemFixHours} hours`, miss: "The kitchen is billed for boxes it may not have.", steps: [
        { w: "First", txt: "Ask whoever counted last to count again.", b: "Ask for a recount", f: "recount" },
        { w: "Then", txt: "Call the vendor: how many boxes did they pack?", call: true },
        { w: "Box really missing", txt: "Tell the chef, trace it with Speedy's or the barge, and ask the vendor for a credit.", b: "Tell the chef", f: "missingChef" },
        { w: "It was a typo", txt: "Mark it sorted out.", b: "Sorted out", f: "sorted" },
      ] };
    case "checkin":
      return { limit: `Check in the same day. Accepted by itself after ${deliverySettings.autoAcceptHours} h`, miss: "Problems found later are hard to credit.", steps: [
        { w: `After ${deliverySettings.checkInReminderHours} h`, txt: "Send the kitchen a reminder.", b: "Remind the kitchen", f: "remindKitchen" },
        { w: "Next morning", txt: "Call the head chef or the storeroom." },
        { w: `${deliverySettings.autoAcceptHours} h`, txt: "Accepted by itself with the hand-over counts. Nothing to do." },
      ] };
    case "credit":
    case "decide":
      return { limit: `Vendor answers within ${paySettings.vendorCreditAnswerHours} h`, miss: "The statement goes out without this credit.", steps: [
        { w: "Now", txt: "Send the vendor a reminder.", b: "Send reminder", f: "remindCredit" },
        { w: "Next day", txt: "Call the vendor. If they agree on the phone, approve it.", b: "Approved by phone", f: "creditOk", call: true },
        { w: `${paySettings.vendorCreditAnswerHours} h`, txt: "Still no answer: the order desk decides from the photos and counts." },
      ] };
    case "card":
      return { limit: `Retried every ${paySettings.retryFailedChargeHours} h`, miss: `New orders pause after ${paySettings.pauseOrdersAfterFailedDays} days.`, steps: [
        { w: "Now", txt: "Retry the charge. The card may have been topped up." },
        { w: "Still failing", txt: "Call accounts and ask them to update the card on file." },
      ] };
    case "pay":
      return { limit: "Approve on pay day by noon", miss: "Vendors are paid late and see “late” after 3 days.", steps: [
        { w: "Now", txt: "Remind the approver and their backup.", b: "Remind approver", f: "remindPay" },
        { w: "Pay day, 10 am", txt: "Call the property's accounts office." },
        { w: "Pay day, noon", txt: "Not approved: tell the vendors so they're not surprised.", b: "Tell the vendors", f: "payLate" },
      ] };
  }
}

export const SCENARIOS: [Kind, string][] = [
  ["confirm", "A vendor hasn't confirmed"],
  ["answer", "A chef hasn't answered changes"],
  ["drops", "A vendor is late to drop"],
  ["ferry", "The sailing is cancelled or full"],
  ["barge", "The barge isn't running"],
  ["collect", "No driver at Spanish Town, or a box is missing"],
  ["handover", "No boat at Gun Creek, or food arrives warm"],
  ["count", "The box count doesn't match"],
  ["checkin", "The kitchen hasn't checked in"],
  ["credit", "A vendor hasn't answered a credit"],
  ["pay", "An approver hasn't approved"],
];

// ── Orders by stage (design B v10) ──
export type StageKey = "confirm" | "changes" | "pack" | "depart" | "arrive" | "checkin" | "settle";
export const STAGES: { k: StageKey; n: string; sh: string; who: string; when: string; watch: string[] }[] = [
  { k: "confirm", n: "Vendors confirm", sh: "Confirm", who: "Vendors", when: `by ${ft(plannerSettings.vendorConfirmBy)} the weekday before; we call at ${ft(plannerSettings.orderDeskCallAt)}`, watch: ["Every vendor said yes", "Shorts flagged to the chef", "Boxes packed stated"] },
  { k: "changes", n: "Chef answers changes", sh: "Changes", who: "Chef", when: `by ${ft(plannerSettings.changesAnswerBy)}, then the ${ruleName()}`, watch: ["What's short, swapped or repriced", "Value at stake", "Only agreed items go"] },
  { k: "pack", n: "Pack and drop", sh: "Pack, drop", who: "Vendors", when: `drop by ${ft(speedys.normal.dropBy)} at Speedy's or Trellis Bay`, watch: ["Drop place and time", "Boxes packed", "Chilled goods in coolers"] },
  { k: "depart", n: "Ferry or barge out", sh: "Sailing", who: "Order desk", when: `${speedys.normal.sails} sailing; barge about ${barge.departs}`, watch: ["Receipt count matches the drop", "ETA sent to each property", "Backup sailing ready"] },
  { k: "arrive", n: "Last mile", sh: "Last mile", who: "Driver and property", when: `Spanish Town ${speedys.normal.spanishTown}; Gun Creek ${speedys.normal.gunCreek}, wait ${deliverySettings.gunCreekWaitMinutes} min`, watch: ["Count at each hand-over", "Name and photo of who took it", "Boxes in the cooler"] },
  { k: "checkin", n: "Kitchen checks in", sh: "Check-in", who: "Kitchen", when: `same day; reminder after ${deliverySettings.checkInReminderHours} h; accepted by itself after ${deliverySettings.autoAcceptHours} h`, watch: ["Counts and quality", "Credits with photos"] },
  { k: "settle", n: "Credits and pay", sh: "Settle", who: "Vendors and approver", when: `credits in ${paySettings.vendorCreditAnswerHours} h; approve on pay day by noon`, watch: ["Open credits", "Statement total", "Approver and backup"] },
];
export const STAGE_INDEX = Object.fromEntries(STAGES.map((s, i) => [s.k, i])) as Record<StageKey, number>;
/** Task kinds that belong to a stage (used to place group tasks). */
export const KIND_STAGE: Partial<Record<Kind, StageKey>> = { confirm: "confirm", answer: "changes", drops: "pack", ferry: "depart", barge: "depart", collect: "arrive", handover: "arrive", checkin: "checkin", pay: "settle" };

function voStage(vo: VendorOrder): StageKey | "done" {
  if (vo.status === "sent") return "confirm";
  if (vo.status === "checked_in") return "done";
  if (readyToCheckIn(vo)) return "checkin";
  const n = nextStage(vo);
  if (n === "dropped") return "pack";
  if (n === "departed") return "depart";
  if (n === "collected" || n === "handed_over") return "arrive";
  return "checkin";
}

export function stageOf(order: Order, vos: VendorOrder[]): StageKey | "done" {
  const live = vos.filter((v) => v.status !== "removed");
  const st = live.map(voStage).filter((s): s is StageKey => s !== "done");
  if (!st.length) {
    const openCredit = live.some((v) => v.credits.some((c) => c.status === "requested" || c.status === "disputed"));
    return order.status === "closed" && !openCredit ? "done" : "settle";
  }
  const min = st.reduce((a, s) => (STAGE_INDEX[s] < STAGE_INDEX[a] ? s : a));
  if (live.some((v) => pendingCount(v) > 0) && STAGE_INDEX[min] <= STAGE_INDEX.pack) return "changes";
  return min;
}

export const ROUTE_SHORT: Record<VendorOrder["shipment"]["route"], string> = {
  speedys_gun_creek: "Speedy's to Gun Creek",
  speedys_spanish_town: "Speedy's, they collect",
  barge: "Barge",
  vendor_delivers: "Vendor delivers",
};
export { routeLabel };
