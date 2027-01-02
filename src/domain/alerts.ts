// Which text alerts are due right now. Pure: the server sends them (src/server/alerts.ts).
// Each alert carries one key per thing it tells someone about; a key is texted once, ever.
// So the same check every 5 minutes never repeats itself, and texts that pile up while one
// person is out of hours are grouped into one when the morning comes.
import { poNumber } from "./po";
import { answerDeadline, pendingCount } from "./answers";
import { addDays, formatDay, formatTime, friendlyTime, todayISO, tortolaInstant, orderDay } from "./dates";
import { canDrop, checkInReminderDue, etaMessage, readyToCheckIn } from "./delivery";
import { monthLabel, payDateFor, previewDateFor, statementsFor } from "./settle";
import { usd } from "./money";
import { alertSettings, plannedSailings, plannerSettings, speedys } from "./settings";
import type { Order, OrderLine, PaymentRun, Problem, Property, Role, Vendor, VendorOrder } from "./types";

export type Audience =
  | { kind: "vendor"; vendorId: string; roles: Role[] }
  | { kind: "property"; propertyId: string; roles: Role[] }
  | { kind: "team" }
  | { kind: "drivers" };

export type AlertKind = "new_order" | "confirm_reminder" | "order_placed" | "order_confirmed" | "vendor_late" | "desk_new_order" | "answers" | "drop_reminder" | "not_dropped" | "changes" | "changes_reminder" | "on_the_way" | "at_gun_creek" | "check_in_reminder" | "credit" | "problem" | "pay_day" | "driver_run" | "price_list" | "test" | "sailing_changed";

export interface AlertIntent {
  kind: AlertKind;
  keys: string[];
  to: Audience;
  text: string;
}

export interface AlertInput {
  now: Date;
  orders: Order[];
  vendorOrders: VendorOrder[];
  problems: Problem[];
  payRuns: PaymentRun[];
  properties: Property[];
  vendors: Vendor[];
}

const HOUR = 3600_000;
const ORDERERS: Role[] = ["chef", "bartender", "purchasing", "owner"];
const KITCHEN: Role[] = ["chef", "bartender", "purchasing", "owner", "receiver"];
const VENDORS: Role[] = ["vendor_admin", "vendor_staff"];
const MONEY: Role[] = ["accounts", "purchasing", "owner"];

/** Inside waking hours, Tortola time. Outside, alerts wait. */
export function awake(now: Date, s = alertSettings): boolean {
  const day = todayISO(now);
  return now >= tortolaInstant(day, s.awakeFrom) && now < tortolaInstant(day, s.awakeTo);
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// Each name once ("Gourmet Foods and Gourmet Foods" when one vendor had two orders, rehearsal 02/01).
const names = (all: string[]) => {
  const xs = [...new Set(all)];
  return xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
};
function groupBy<T>(xs: T[], key: (x: T) => string): T[][] {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return [...m.values()];
}
const lastAt = (vo: VendorOrder, stage: string) => [...vo.checkpoints].reverse().find((c) => c.stage === stage)?.at;

export function alertsDue(input: AlertInput, sent: ReadonlySet<string>, s = alertSettings): AlertIntent[] {
  const { now, orders, vendorOrders, problems, properties, vendors } = input;
  if (!awake(now, s)) return [];
  const t = now.getTime();
  const url = s.appUrl;
  const prop = (id: string) => properties.find((p) => p.id === id);
  /** Rehearsal (test) kitchen or vendor: the order desk isn't chased about these (QA 29/12). */
  const isTestVo = (v: VendorOrder) => !!prop(v.propertyId)?.test || !!vendors.find((x) => x.id === v.vendorId)?.test;
  const pName = (id: string) => prop(id)?.name.replace("Rosewood ", "") ?? id;
  const vName = (id: string) => vendors.find((v) => v.id === id)?.name ?? id;
  const order = (id: string) => orders.find((o) => o.id === id);
  const fresh = (iso: string | undefined, hours: number) => !!iso && t - Date.parse(iso) < hours * HOUR && Date.parse(iso) <= t + 60_000;
  const out: AlertIntent[] = [];
  const add = (kind: AlertKind, keys: string[], to: Audience, text: string) => {
    const unsent = keys.filter((k) => !sent.has(k));
    if (unsent.length) out.push({ kind, keys: unsent, to, text });
  };
  const live = vendorOrders.filter((v) => v.status !== "removed");

  // Vendors: new orders, grouped per vendor; then the 7 pm reminder.
  const toConfirm = live.filter((v) => v.status === "sent" && fresh(order(v.orderId)?.placedAt, s.freshHours) && !sent.has(`new_order:${v.id}`));
  for (const g of groupBy(toConfirm, (v) => v.vendorId)) {
    const lines = g.map((v) => `PO ${poNumber(v)} for ${pName(v.propertyId)}, ${formatDay(v.shipment.deliveryDate)}`);
    add("new_order", g.map((v) => `new_order:${v.id}`), { kind: "vendor", vendorId: g[0].vendorId, roles: VENDORS },
      `MarketBVI: ${g.length === 1 ? "new order" : `${g.length} new orders`} — ${lines.join("; ")}. Please confirm by ${friendlyTime(plannerSettings.vendorConfirmBy)} on ${formatDay(orderDay(g[0].shipment.deliveryDate))}: ${url}/vendor`);
  }
  const unconfirmed = live.filter((v) => {
    if (v.status !== "sent") return false;
    const by = tortolaInstant(orderDay(v.shipment.deliveryDate), plannerSettings.vendorConfirmBy).getTime();
    return t >= by - s.vendorReminderBeforeMin * 60_000 && t < by;
  });
  for (const g of groupBy(unconfirmed, (v) => v.vendorId))
    add("confirm_reminder", g.map((v) => `confirm_reminder:${v.id}`), { kind: "vendor", vendorId: g[0].vendorId, roles: VENDORS },
      `MarketBVI reminder: ${names(g.map((v) => `PO ${poNumber(v)} (${pName(v.propertyId)})`))} still to confirm by ${friendlyTime(plannerSettings.vendorConfirmBy)} today: ${url}/vendor`);

  // Two sign-offs (Sea World): the first person confirmed, the vendor's other people approve. Sent with the approved
  // "orders to confirm" template, so it needs no new template at Meta.
  const toApprove = live.filter((v) => v.confirmDraft && fresh(v.confirmDraft.at, s.freshHours) && !sent.has(`approve:${v.id}:${v.confirmDraft.at}`));
  for (const g of groupBy(toApprove, (v) => v.vendorId))
    add("confirm_reminder", g.map((v) => `approve:${v.id}:${v.confirmDraft!.at}`), { kind: "vendor", vendorId: g[0].vendorId, roles: VENDORS },
      `MarketBVI: ${names(g.map((v) => `PO ${poNumber(v)} (${pName(v.propertyId)}) confirmed by ${v.confirmDraft!.by}`))}. A second person at ${vName(g[0].vendorId)} needs to approve it before it goes to the kitchen: ${url}/vendor`);

  // Kitchens follow their order (founder 29/12: "the buyer should get the messages that accompany the order").
  // Placed: everyone who orders at the place (the chef sees the bar's order too).
  for (const o of orders.filter((o) => fresh(o.placedAt, s.freshHours))) {
    const mine = live.filter((v) => v.orderId === o.id);
    if (!mine.length) continue;
    const first = mine[0];
    add("order_placed", [`placed:${o.id}`], { kind: "property", propertyId: o.propertyId, roles: ORDERERS },
      `MarketBVI: ${o.placedBy} placed ${o.id} for ${formatDay(first.shipment.deliveryDate)} with ${names([...new Set(mine.map((v) => vName(v.vendorId)))])}. Vendors confirm by ${friendlyTime(plannerSettings.vendorConfirmBy)} on ${formatDay(orderDay(first.shipment.deliveryDate))}: ${url}/buyer/orders/${o.id}`);
  }
  // Order desk: every new order from a client, to keep track (founder 29/12). Rehearsal (test) orders left out.
  for (const o of orders.filter((o) => fresh(o.placedAt, s.freshHours) && !prop(o.propertyId)?.test)) {
    const mine = live.filter((v) => v.orderId === o.id);
    if (!mine.length) continue;
    const goods = mine.reduce((n, v) => n + v.lines.reduce((m, l) => m + l.price * l.qtyOrdered, 0), 0);
    add("desk_new_order", [`desk_new_order:${o.id}`], { kind: "team" },
      `MarketBVI: new order ${o.id} from ${pName(o.propertyId)} (${o.placedBy}) for ${formatDay(mine[0].shipment.deliveryDate)}: ${names(mine.map((v) => `${vName(v.vendorId)} ${usd(v.lines.reduce((m, l) => m + l.price * l.qtyOrdered, 0))}`))} (${usd(goods)} in all): ${url}/team`);
  }
  // Confirmed as ordered (with changes, the "changes" message goes instead). Says when every vendor has confirmed.
  const asOrdered = live.filter((v) => v.status !== "sent" && !v.confirmDraft && pendingCount(v) === 0 && fresh(v.confirmedAt ?? undefined, s.freshHours) && !v.lines.some((l) => l.change));
  for (const g of groupBy(asOrdered.filter((v) => !sent.has(`confirmed:${v.id}:${v.confirmedAt}`)), (v) => v.orderId)) {
    const all = live.filter((v) => v.orderId === g[0].orderId);
    const done = all.filter((v) => v.status !== "sent" && !v.confirmDraft).length;
    const tail = done === all.length ? (all.length === 1 ? "It's confirmed" : `All ${all.length} vendors have confirmed`) : `${done} of ${all.length} vendors confirmed so far`;
    add("order_confirmed", g.map((v) => `confirmed:${v.id}:${v.confirmedAt}`), { kind: "property", propertyId: g[0].propertyId, roles: ORDERERS },
      `MarketBVI: ${names(g.map((v) => vName(v.vendorId)))} confirmed ${g[0].orderId} for ${formatDay(g[0].shipment.deliveryDate)} as ordered. ${tail}: ${url}/buyer/orders/${g[0].orderId}`);
  }
  // Still not confirmed after 1 pm: the kitchen knows, and the order desk calls.
  const late = live.filter((v) => {
    if (v.status !== "sent") return false;
    const by = tortolaInstant(orderDay(v.shipment.deliveryDate), plannerSettings.vendorConfirmBy).getTime();
    return t >= by + s.vendorLateAfterMin * 60_000 && t < by + 6 * HOUR;
  });
  const lateDesk = late.filter((v) => !isTestVo(v));
  for (const g of groupBy(late, (v) => v.orderId))
    add("vendor_late", g.map((v) => `late:${v.id}`), { kind: "property", propertyId: g[0].propertyId, roles: ORDERERS },
      `MarketBVI: ${names(g.map((v) => vName(v.vendorId)))} hasn't confirmed ${g[0].orderId} for ${formatDay(g[0].shipment.deliveryDate)} yet. The order desk is calling: ${url}/buyer/orders/${g[0].orderId}`);
  if (lateDesk.length)
    add("vendor_late", lateDesk.map((v) => `late_desk:${v.id}`), { kind: "team" },
      `MarketBVI: not confirmed after ${friendlyTime(plannerSettings.vendorConfirmBy)}: ${names(lateDesk.map((v) => `${vName(v.vendorId)} PO ${poNumber(v)} (${pName(v.propertyId)})`))}. Call them: ${url}/team`);

  // Kitchens: changes to answer (each confirmation once), then the 9 pm reminder per order.
  const withChanges = live.filter((v) => pendingCount(v) > 0 && t < answerDeadline(v).getTime());
  for (const g of groupBy(withChanges.filter((v) => !sent.has(`changes:${v.id}:${v.confirmedAt}`)), (v) => v.orderId)) {
    const what = g.map((v) => `${vName(v.vendorId)} ${plural(pendingCount(v), "change")}`);
    add("changes", g.map((v) => `changes:${v.id}:${v.confirmedAt}`), { kind: "property", propertyId: g[0].propertyId, roles: ORDERERS },
      `MarketBVI: ${names(what)} on ${g[0].orderId} for ${formatDay(g[0].shipment.deliveryDate)}. Answer by ${friendlyTime(plannerSettings.changesAnswerBy)}: ${url}/buyer/orders/${g[0].orderId}`);
  }
  const lateAnswers = withChanges.filter((v) => t >= answerDeadline(v).getTime() - s.chefReminderBeforeMin * 60_000);
  for (const g of groupBy(lateAnswers, (v) => v.orderId))
    add("changes_reminder", [`changes_reminder:${g[0].orderId}:${g[0].shipment.deliveryDate}`], { kind: "property", propertyId: g[0].propertyId, roles: ORDERERS },
      `MarketBVI reminder: ${plural(g.reduce((n, v) => n + pendingCount(v), 0), "change")} on ${g[0].orderId} still to answer by ${friendlyTime(plannerSettings.changesAnswerBy)}. After that we decide for you: ${url}/buyer/orders/${g[0].orderId}`);

  // Vendors: the kitchen's answers to their changes (or the 3 pm rule's), once all are answered, so they pack the
  // right thing (founder 29/12). Sent again only if a later confirmation brings new changes and new answers.
  // Removed ones too: the kitchen said no to everything, so the vendor must hear "send nothing" (QA 29/12).
  const answered = vendorOrders.filter((v) => v.status !== "sent" && !v.checkIn && pendingCount(v) === 0 && v.lines.some((l) => l.change && l.answer));
  for (const v of answered) {
    const lastAt = v.lines.reduce((m, l) => (l.answer && l.answer.at > m ? l.answer.at : m), "");
    if (!fresh(lastAt, s.freshHours)) continue;
    const auto = v.lines.some((l) => l.answer?.auto);
    const what = v.lines.filter((l) => l.change && l.answer).map((l) => `${l.name}: ${packAnswer(l)}`);
    add("answers", [`answers:${v.id}:${lastAt}`], { kind: "vendor", vendorId: v.vendorId, roles: VENDORS },
      `MarketBVI: ${auto ? `no answer from ${pName(v.propertyId)} by ${friendlyTime(plannerSettings.changesAnswerBy)}, so the ${friendlyTime(plannerSettings.changesAnswerBy)} rule decided` : `${pName(v.propertyId)} answered your changes`} on PO ${poNumber(v)} for ${formatDay(v.shipment.deliveryDate)}. ${what.join("; ")}. ${v.status === "removed" ? "Nothing left to send: don't send this PO" : "Pack this"}: ${url}/vendor/orders/${v.id}`);
  }

  // Vendors, delivery morning: drop by 10:00 at Speedy's (and count the boxes then, if not counted yet).
  const toDrop = live.filter((v) => v.shipment.deliveryDate === today0Of(now) && v.shipment.dropPoint === "speedys_road_town" && canDrop(v));
  if (now >= tortolaInstant(today0Of(now), s.dropReminderAt))
    for (const g of groupBy(toDrop.filter((v) => now < tortolaInstant(v.shipment.deliveryDate, v.shipment.dropBy)), (v) => v.vendorId))
      add("drop_reminder", g.map((v) => `drop_reminder:${v.id}`), { kind: "vendor", vendorId: g[0].vendorId, roles: VENDORS },
        `MarketBVI: today, drop ${plural(g.length, "PO")} at Speedy's Road Town by ${friendlyTime(g[0].shipment.dropBy)} for the ${friendlyTime(g[0].shipment.sailing ?? speedys.normal.sails)}: ${names(g.map((v) => `${poNumber(v)} (${pName(v.propertyId)})`))}. Tap Mark as dropped${g.some((v) => v.boxesPacked == null) ? " and count the boxes as you hand them over" : ""}: ${url}/vendor`);
  // Not dropped by the drop time: the order desk and the vendor, a few minutes after (the ferry won't wait).
  const notDropped = toDrop.filter((v) => {
    const by = tortolaInstant(v.shipment.deliveryDate, v.shipment.dropBy).getTime();
    return t >= by + s.vendorLateAfterMin * 60_000 && t < by + 4 * HOUR;
  });
  for (const g of groupBy(notDropped, (v) => v.vendorId))
    add("not_dropped", g.map((v) => `not_dropped:${v.id}:${v.shipment.sailing}`), { kind: "vendor", vendorId: g[0].vendorId, roles: VENDORS },
      `MarketBVI: ${plural(g.length, "PO")} not marked dropped at Speedy's yet (${names(g.map((v) => poNumber(v)))}). The ${friendlyTime(g[0].shipment.sailing ?? speedys.normal.sails)} sails soon: drop now, or call us: ${url}/vendor`);
  const notDroppedDesk = notDropped.filter((v) => !isTestVo(v));
  if (notDroppedDesk.length)
    add("not_dropped", notDroppedDesk.map((v) => `not_dropped_desk:${v.id}:${v.shipment.sailing}`), { kind: "team" },
      `MarketBVI: not dropped at Speedy's by ${friendlyTime(notDroppedDesk[0].shipment.dropBy)}: ${names(notDroppedDesk.map((v) => `${vName(v.vendorId)} PO ${poNumber(v)} (${pName(v.propertyId)})`))}. Call them: ${url}/team`);

  // A vendor (or the desk) moved boxes to a later sailing today (rehearsal 02/01: the driver was never told about
  // his second run, the kitchen only learned the new time when the boxes were collected). Once per sailing.
  const later = Object.values(plannedSailings).filter((b) => "gunCreek" in b);
  const moved = live.filter(
    (v) =>
      v.shipment.deliveryDate === todayISO(now) && v.shipment.route === "speedys_gun_creek" && v.shipment.sailing && v.shipment.sailing !== speedys.normal.sails &&
      !v.checkpoints.some((c) => c.stage === "handed_over") && !isTestVo(v) && !sent.has(`sailing_changed:${v.id}:${v.shipment.sailing}`),
  );
  for (const g of groupBy(moved, (v) => v.shipment.sailing!)) {
    const b = later.find((x) => x.sails === g[0].shipment.sailing) as { sails: string; spanishTown: string; gunCreek: string } | undefined;
    const when = `Speedy's ${friendlyTime(g[0].shipment.sailing!)}${b ? ` → Spanish Town ~${friendlyTime(b.spanishTown)} → Gun Creek ~${friendlyTime(b.gunCreek)}` : ""}`;
    add("sailing_changed", g.map((v) => `sailing_changed_driver:${v.id}:${v.shipment.sailing}`), { kind: "drivers" },
      `MarketBVI: change to today's run. ${names(g.map((v) => vName(v.vendorId)))} for ${names(g.map((v) => pName(v.propertyId)))} now on ${when}: ${url}/driver`);
    add("sailing_changed", g.map((v) => `sailing_changed_desk:${v.id}:${v.shipment.sailing}`), { kind: "team" },
      `MarketBVI: moved to the ${friendlyTime(g[0].shipment.sailing!)} today: ${names(g.map((v) => `${vName(v.vendorId)} PO ${poNumber(v)} (${pName(v.propertyId)})`))}. The driver and kitchen were told: ${url}/team`);
    for (const k of groupBy(g, (v) => v.propertyId))
      add("sailing_changed", k.map((v) => `sailing_changed:${v.id}:${v.shipment.sailing}`), { kind: "property", propertyId: k[0].propertyId, roles: KITCHEN },
        `MarketBVI: ${names(k.map((v) => vName(v.vendorId)))} missed the ${friendlyTime(speedys.normal.sails)}. Those boxes now come on Speedy's ${friendlyTime(k[0].shipment.sailing!)}${b ? `, at Gun Creek around ${friendlyTime(b.gunCreek)}` : ""} (${names(k.map((v) => v.orderId))}): ${url}/buyer/orders`);
  }

  // Kitchens: boxes on the way (per sailing), at Gun Creek, and check-in reminder.
  const moving = live.filter((v) => !v.checkIn && fresh(lastAt(v, "departed"), s.movingFreshHours) && !sent.has(`on_the_way:${v.id}`));
  for (const g of groupBy(moving, (v) => `${v.propertyId}|${v.shipment.deliveryDate}|${v.shipment.route}|${v.shipment.sailing}`))
    add("on_the_way", g.map((v) => `on_the_way:${v.id}`), { kind: "property", propertyId: g[0].propertyId, roles: KITCHEN },
      `${etaMessage(pName(g[0].propertyId), g)} ${url}/buyer`);
  const atDock = live.filter((v) => readyToCheckIn(v) && fresh(lastAt(v, "handed_over"), s.movingFreshHours) && !sent.has(`at_gun_creek:${v.id}`));
  for (const g of groupBy(atDock, (v) => `${v.propertyId}|${v.shipment.deliveryDate}`)) {
    const ho = [...g[0].checkpoints].reverse().find((c) => c.stage === "handed_over")!;
    const boxes = g.reduce((n, v) => n + ([...v.checkpoints].reverse()[0]?.count ?? 0), 0);
    add("at_gun_creek", g.map((v) => `at_gun_creek:${v.id}`), { kind: "property", propertyId: g[0].propertyId, roles: KITCHEN },
      `MarketBVI: ${plural(boxes, "box", "boxes")} from ${names(g.map((v) => vName(v.vendorId)))} handed to ${ho.receiver ?? "your boat"} at Gun Creek, ${formatTime(new Date(ho.at))}. Count them and check in: ${url}/buyer/orders`);
  }
  const notCheckedIn = live.filter((v) => checkInReminderDue(v, now));
  for (const g of groupBy(notCheckedIn, (v) => v.propertyId))
    add("check_in_reminder", g.map((v) => `check_in_reminder:${v.id}`), { kind: "property", propertyId: g[0].propertyId, roles: KITCHEN },
      `MarketBVI reminder: please check in ${names(g.map((v) => vName(v.vendorId)))} — count the boxes and mark each line. Problems found later can't be credited: ${url}/buyer/orders`);

  // Vendors: credits to answer (vendor admins).
  const credits = live.flatMap((v) => v.credits.filter((c) => c.status === "requested" && fresh(c.requestedAt, s.freshHours)).map((c) => ({ v, c })));
  for (const g of groupBy(credits, ({ v }) => v.vendorId)) {
    const total = g.reduce((n, { c }) => n + c.amount, 0);
    add("credit", g.map(({ c }) => `credit:${c.id}`), { kind: "vendor", vendorId: g[0].v.vendorId, roles: ["vendor_admin"] },
      `MarketBVI: ${plural(g.length, "credit request")} (${usd(total)}) from ${names([...new Set(g.map(({ v }) => pName(v.propertyId)))])}, with photos. Approve or dispute within 48 h: ${url}/vendor/payments`);
  }

  // Order desk: every new problem (box count off, no boat).
  for (const p of problems.filter((p) => p.status === "open" && fresh(p.createdAt, s.freshHours)))
    add("problem", [`problem:${p.id}`], { kind: "team" }, `MarketBVI problem: ${p.text}. Fix within ${Math.max(1, Math.round((Date.parse(p.dueBy) - t) / HOUR))} h: ${url}/team/todo`);

  // Driver: the day's run, once, in the morning before the boxes are dropped (founder, 4/12).
  const today0 = todayISO(now);
  // Real drivers never see the rehearsal (test) kitchen's or vendor's boxes in their run (same rule as the driver screen).
  const isTest = (v: VendorOrder) => !!prop(v.propertyId)?.test || !!vendors.find((x) => x.id === v.vendorId)?.test;
  const run = live.filter((v) => v.shipment.deliveryDate === today0 && v.shipment.route === "speedys_gun_creek" && v.status !== "sent" && !v.checkIn && !isTest(v));
  if (run.length && now < tortolaInstant(today0, speedys.normal.sails)) {
    const lines = [...new Set(run.map((v) => v.propertyId))].map((pid) => {
      const vos = run.filter((v) => v.propertyId === pid);
      // Counted when packing (29/12): the estimate until the drop, said as "about".
      const boxes = vos.reduce((n, v) => n + (v.boxesPacked ?? v.shipment.estBoxes), 0);
      const about = vos.some((v) => v.boxesPacked == null) ? "about " : "";
      return `${pName(pid)} ${about}${plural(boxes, "box", "boxes")} (${names(vos.map((v) => vName(v.vendorId)))})`;
    });
    add("driver_run", [`driver_run:${today0}`], { kind: "drivers" },
      `MarketBVI run today: Speedy's ${friendlyTime(speedys.normal.sails)} → Spanish Town ~${friendlyTime(speedys.normal.spanishTown)} → Gun Creek ~${friendlyTime(speedys.normal.gunCreek)}. ${lines.join("; ")}. ${url}/driver`);
  }

  // Weekly price lists (founder, 15/12): on the vendor's day, from 8 am, the vendor's people and the order desk.
  const dueLists = vendors.filter((v) => !v.test && v.priceListDay !== undefined && new Date(`${today0}T12:00:00Z`).getUTCDay() === v.priceListDay);
  if (dueLists.length && now >= tortolaInstant(today0, s.priceListAt)) {
    for (const v of dueLists)
      add("price_list", [`price_list:${v.id}:${today0}`], { kind: "vendor", vendorId: v.id, roles: VENDORS },
        `MarketBVI: please send this week's price list for ${v.name} today (reply with the file, or update prices in the app), so kitchens order at the right prices: ${url}/vendor/products`);
    add("price_list", dueLists.map((v) => `price_list_desk:${v.id}:${today0}`), { kind: "team" },
      `MarketBVI: new weekly price list${dueLists.length === 1 ? "" : "s"} due today from ${names(dueLists.map((v) => v.name))}. Ask for ${dueLists.length === 1 ? "it" : "them"} if not in by noon, then load the prices: ${url}/team/catalog`);
  }

  // Approvers: statements ready (preview day) and pay day itself, if not approved yet.
  const today = todayISO(now);
  for (const property of properties) {
    const month = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7); // last month
    if (input.payRuns.some((r) => r.propertyId === property.id && r.month === month)) continue;
    const pay = payDateFor(property, month);
    const stage = today === previewDateFor(property, month) ? "preview" : today === pay ? "due" : null;
    if (!stage) continue;
    const st = statementsFor(property, month, vendors, vendorOrders, input.payRuns);
    const toPay = st.reduce((n, x) => n + x.toPay, 0);
    if (toPay <= 0) continue;
    add("pay_day", [`pay_day:${property.id}:${month}:${stage}`], { kind: "property", propertyId: property.id, roles: MONEY },
      stage === "preview"
        ? `MarketBVI: ${monthLabel(month)} statements for ${pName(property.id)} are ready — ${usd(toPay)} to ${plural(st.filter((x) => x.toPay > 0).length, "vendor")}. Approve by noon ${formatDay(pay)}: ${url}/buyer/pay`
        : `MarketBVI: today is pay day for ${pName(property.id)} — ${usd(toPay)} for ${monthLabel(month)} waiting for approval by noon: ${url}/buyer/pay`);
  }
  return out;
}

/**
 * A phone number as +1284… (BVI) or any +country number. Local 7-digit BVI numbers get +1 284;
 * 10-digit numbers get +1. Returns null if it doesn't look like a phone number.
 */
export function normalizePhone(raw: string): string | null {
  const plus = raw.trim().startsWith("+");
  const d = raw.replace(/\D/g, "");
  if (plus) return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
  if (d.length === 7) return `+1284${d}`;
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith("1")) return `+${d}`;
  return null;
}

/** What the vendor packs for one answered change, in plain words. */
function packAnswer(l: OrderLine): string {
  const c = l.change!, a = l.answer!;
  if (c.kind === "swap") return a.choice === "accept" ? `send the swap (${c.name})` : "don't send the swap";
  if (c.kind === "price") return a.choice === "accept" ? `send at the new price (${usd(c.newPrice)})` : "don't send it";
  if (a.choice === "find_elsewhere") return "they'll get it elsewhere, don't send it";
  if (a.choice === "dont_send") return "don't send it";
  return c.kind === "out" ? "noted, none to send" : `send what you have (${l.qtyConfirmed ?? 0} ${l.unit})`;
}

const today0Of = (now: Date) => todayISO(now);
