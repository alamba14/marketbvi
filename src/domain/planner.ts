// The delivery planner. The buyer picks a day; this decides, per vendor,
// which day it really arrives, how it travels and what it costs.
// Rules: docs/SCOPE.md and the developer brief §2.4.
import { addDays, formatDay, formatTime, todayISO, tortolaInstant, weekdayOf, orderDay, marketClosedOn } from "./dates";
import { computeCharges, cents } from "./money";
import { barge, plannerSettings, publicHolidays, speedys, vendorOwnDelivery } from "./settings";
import type { CartLine, DayCharges, PlannedShipment, Product, Property, Vendor, VendorOrder } from "./types";

type Settings = typeof plannerSettings;

/** First delivery day (never Sunday) whose 6 pm cutoff hasn't passed. Monday's cutoff is Saturday. */
export function earliestDeliveryDate(now: Date = new Date(), s: Settings = plannerSettings): string {
  let d = addDays(todayISO(now), 1);
  while (!isDeliveryDay(d) || now >= orderCutoff(d, s)) d = addDays(d, 1);
  return d;
}

/** The next delivery day ordered on the same day as `iso` (Friday's order covers Saturday and Monday), or null. */
export function alsoOrderedWith(iso: string): string | null {
  let d = addDays(iso, 1);
  while (!isDeliveryDay(d)) d = addDays(d, 1);
  return orderDay(d) === orderDay(iso) ? d : null;
}

/** Monday to Saturday, except days MarketBVI doesn't work (settings.marketClosedDays). */
export const isDeliveryDay = (iso: string): boolean => weekdayOf(iso) !== 0 && !marketClosedOn(iso);

/** Delivery days offered as chips: Mon–Sat (Speedy's cargo days), from the earliest open date — plus any day still in its late window. */
export function deliveryDayOptions(now: Date = new Date(), count = 6): string[] {
  const out: string[] = [];
  // Days still open only for late additions (after 10 am, until 2 pm on their order day) come first.
  for (let d = addDays(todayISO(now), 1); d < earliestDeliveryDate(now); d = addDays(d, 1))
    if (isDeliveryDay(d) && now < lastCallFor(d)) out.push(d);
  let d = earliestDeliveryDate(now);
  while (out.length < count) {
    if (isDeliveryDay(d)) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

/** Cutoff for a delivery day: 10 am on its order day (the weekday before; Friday for Saturday and Monday). */
export function orderCutoff(deliveryDate: string, s: Settings = plannerSettings): Date {
  return tortolaInstant(orderDay(deliveryDate), s.orderCutoff);
}

/** BVI public holiday on this day ("Christmas Day"), or null. */
export const holidayOn = (iso: string): string | null => publicHolidays[iso] ?? null;

/** Does this vendor deliver on this day? Its delivery days, minus public holidays if it closes on them. */
export const vendorDelivers = (vendor: Vendor, iso: string): boolean =>
  vendor.deliveryDays.includes(weekdayOf(iso)) && !(vendor.closedOnHolidays && holidayOn(iso));

/** When this vendor's orders for a delivery day close: 10 am, or 2 pm for a vendor that takes late additions. */
export function vendorCutoff(vendor: Vendor, deliveryDate: string, s: Settings = plannerSettings): Date {
  return vendor.lateOrders ? tortolaInstant(orderDay(deliveryDate), s.lateOrdersUntil) : orderCutoff(deliveryDate, s);
}

/** The last moment anything can still be added for a delivery day (the late window). */
export const lastCallFor = (deliveryDate: string, s: Settings = plannerSettings): Date => tortolaInstant(orderDay(deliveryDate), s.lateOrdersUntil);

/** When the vendor confirms: 1 pm on the order day — 2:30 pm for a late addition (placed after the 10 am cutoff). */
export function vendorConfirmBy(deliveryDate: string, s: Settings = plannerSettings, placedAt?: Date): Date {
  const late = placedAt && placedAt >= orderCutoff(deliveryDate, s);
  return tortolaInstant(orderDay(deliveryDate), late ? s.lateConfirmBy : s.vendorConfirmBy);
}

export function estimateBoxes(goods: number, s: Settings = plannerSettings): number {
  return goods <= 0 ? 0 : Math.max(1, Math.ceil(goods / s.boxValue));
}

/** What goes in a vendor's boxes, for the estimate before the vendor counts them. */
export interface BoxMix {
  /** Goods value of everything except wine and spirits: one box per boxValue. */
  goods: number;
  /** Wine and spirits by the bottle (or each): bottlesPerBox to a box. */
  bottles: number;
  /** Wine and spirits sold by the case: a box each. */
  cases: number;
}

/** Estimated boxes for one vendor (founder 28/12): bottles by count, not by value; everything else by value. */
export function estimateMixBoxes(m: BoxMix, s: Settings = plannerSettings): number {
  const n = (m.goods > 0 ? Math.ceil(m.goods / s.boxValue) : 0) + Math.ceil(m.bottles / s.bottlesPerBox) + m.cases;
  return m.goods > 0 || m.bottles > 0 || m.cases > 0 ? Math.max(1, n) : 0;
}

/** Wine and spirits are boxed by the bottle; a case is a box of its own. */
export function addToMix(m: BoxMix, p: { category: string; unit: string; price: number }, qty: number): BoxMix {
  if (p.category !== "wine_spirits") return { ...m, goods: cents(m.goods + p.price * qty) };
  if (/^case/i.test(p.unit)) return { ...m, cases: m.cases + Math.ceil(qty) };
  return { ...m, bottles: m.bottles + qty };
}

interface PlanInput {
  property: Property;
  vendors: Vendor[];
  products: Product[];
  lines: CartLine[];
  requestedDate: string;
  settings?: Settings;
  /** This property's vendor orders already placed: a Gun Creek trip they're on is shared (one fee per trip). */
  earlier?: VendorOrder[];
  /** When given (placing an order, the cart), a vendor whose own deadline for a day has passed moves to its next day. */
  now?: Date;
}

export interface Plan {
  requestedDate: string;
  useBarge: boolean;
  totalEstBoxes: number;
  shipments: PlannedShipment[];
  charges: DayCharges[];
}

export function planOrder({ property, vendors, products, lines, requestedDate, settings = plannerSettings, earlier = [], now }: PlanInput): Plan {
  const productById = new Map(products.map((p) => [p.id, p]));
  const byVendor = new Map<string, { goods: number; heavyLines: number; mix: BoxMix }>();
  for (const line of lines) {
    const p = productById.get(line.productId);
    if (!p || line.qty <= 0) continue;
    const v = byVendor.get(p.vendorId) ?? { goods: 0, heavyLines: 0, mix: { goods: 0, bottles: 0, cases: 0 } };
    v.goods = cents(v.goods + p.price * line.qty);
    v.mix = addToMix(v.mix, p, line.qty);
    if (p.heavy) v.heavyLines += 1;
    byVendor.set(p.vendorId, v);
  }

  const totalEstBoxes = [...byVendor.values()].reduce((n, v) => n + estimateMixBoxes(v.mix, settings), 0);
  const isBargeDay = (iso: string) => property.bargeDays.includes(weekdayOf(iso));
  const useBarge = isBargeDay(requestedDate) && totalEstBoxes > settings.bargeThresholdBoxes;

  const shipments: PlannedShipment[] = [];
  for (const vendor of vendors) {
    const v = byVendor.get(vendor.id);
    if (!v) continue;
    const estBoxes = estimateMixBoxes(v.mix, settings);
    const estHeavyBoxes = Math.min(estBoxes, v.heavyLines);
    const canSpeedys = vendor.dropPoints.includes("speedys_road_town");
    const canBarge = vendor.dropPoints.includes("trellis_bay_barge");
    const canOwn = vendor.dropPoints.includes("vendor_virgin_gorda");

    const base = { vendorId: vendor.id, estBoxes, estHeavyBoxes, goods: v.goods };

    if (!canOwn && !canSpeedys && (!canBarge || property.bargeDays.length === 0)) {
      shipments.push({
        ...base,
        deliveryDate: requestedDate,
        route: "barge",
        dropPoint: "trellis_bay_barge",
        dropBy: barge.dropBy,
        sailing: null,
        eta: barge.arrives,
        arrivesAt: "your dock",
        note: `${vendor.name} only ships on the Trellis Bay barge, and ${property.name} has no barge set up. Remove these lines or ask the order desk.`,
        excluded: true,
      });
      continue;
    }

    // Too late for the asked day: never moved silently (that would split the delivery) — the chef removes it or picks another day.
    if (now && vendorDelivers(vendor, requestedDate) && now >= vendorCutoff(vendor, requestedDate, settings)) {
      const day = formatDay(requestedDate).split(" ")[0];
      shipments.push({
        ...base,
        deliveryDate: requestedDate,
        route: "speedys_gun_creek",
        dropPoint: "speedys_road_town",
        dropBy: speedys.normal.dropBy,
        sailing: null,
        eta: "",
        arrivesAt: "",
        note: `Too late for ${day}: ${vendor.name}'s orders closed at ${formatTime(vendorCutoff(vendor, requestedDate, settings))}. Remove its items or pick another day.`,
        excluded: true,
        tooLate: true,
      });
      continue;
    }
    const why =
      vendor.deliveryDays.includes(weekdayOf(requestedDate)) && vendor.closedOnHolidays && holidayOn(requestedDate)
        ? `${vendor.name} is closed for ${holidayOn(requestedDate)}`
        : null;

    let placed = false;
    for (let i = 0; i < settings.lookaheadDays && !placed; i++) {
      const day = addDays(requestedDate, i);
      if (weekdayOf(day) === 0 || !vendorDelivers(vendor, day) || (now && now >= vendorCutoff(vendor, day, settings))) continue;

      let route: "barge" | "speedys" | "own" | null = null;
      if (canOwn) route = "own"; // on Virgin Gorda already: the vendor brings it, no ferry, no car
      else if (i === 0 && useBarge && canBarge) route = "barge";
      else if (canSpeedys) route = "speedys";
      else if (canBarge && isBargeDay(day)) route = "barge";
      if (!route) continue;

      let note: string | null = null;
      if (i > 0) {
        note = why
          ? `${why} — arrives ${formatDay(day)}.`
          : route === "barge" && !canSpeedys
            ? `${vendor.name} only ships on the barge — arrives on your next barge day, ${formatDay(day)}.`
            : `${vendor.name} doesn't deliver on ${formatDay(requestedDate).split(" ")[0]} — arrives ${formatDay(day)}.`;
      }

      if (route === "own") {
        const gc = property.deliveryPoint === "gun_creek";
        shipments.push({
          ...base,
          deliveryDate: day,
          route: "vendor_delivers",
          dropPoint: "vendor_virgin_gorda",
          dropBy: vendor.ownDeliveryEta ?? vendorOwnDelivery.defaultEta,
          sailing: null,
          eta: vendor.ownDeliveryEta ?? vendorOwnDelivery.defaultEta,
          arrivesAt: gc ? "Gun Creek" : "your door",
          note,
          excluded: false,
        });
      } else if (route === "barge") {
        shipments.push({ ...base, deliveryDate: day, route: "barge", dropPoint: "trellis_bay_barge", dropBy: barge.dropBy, sailing: null, eta: barge.arrives, arrivesAt: "your dock", note, excluded: false });
      } else {
        const gc = property.deliveryPoint === "gun_creek";
        shipments.push({
          ...base,
          deliveryDate: day,
          route: gc ? "speedys_gun_creek" : "speedys_spanish_town",
          dropPoint: "speedys_road_town",
          dropBy: speedys.normal.dropBy,
          sailing: speedys.normal.sails,
          eta: gc ? speedys.normal.gunCreek : speedys.normal.spanishTown,
          arrivesAt: gc ? "Gun Creek" : "Spanish Town ferry dock",
          note,
          excluded: false,
        });
      }
      placed = true;
    }

    if (!placed) {
      shipments.push({
        ...base,
        deliveryDate: requestedDate,
        route: "speedys_gun_creek",
        dropPoint: "speedys_road_town",
        dropBy: speedys.normal.dropBy,
        sailing: speedys.normal.sails,
        eta: speedys.normal.gunCreek,
        arrivesAt: "Gun Creek",
        note: `${vendor.name} has no delivery day in the next week. Ask the order desk.`,
        excluded: true,
      });
    }
  }

  return { requestedDate, useBarge, totalEstBoxes, shipments, charges: chargesByDay(shipments, earlier) };
}

/** MarketBVI charges per delivery day (one property, all vendors that arrive that day). */
export function chargesByDay(shipments: PlannedShipment[], earlier: VendorOrder[] = []): DayCharges[] {
  const days = [...new Set(shipments.filter((s) => !s.excluded).map((s) => s.deliveryDate))].sort();
  return days.map((deliveryDate) => {
    const sh = shipments.filter((s) => !s.excluded && s.deliveryDate === deliveryDate);
    const speedysSh = sh.filter((s) => s.route === "speedys_gun_creek" || s.route === "speedys_spanish_town");
    return {
      deliveryDate,
      charges: computeCharges({
        goods: sh.reduce((n, s) => n + s.goods, 0),
        gunCreekBoxes: sh.filter((s) => s.route === "speedys_gun_creek").reduce((n, s) => n + s.estBoxes, 0),
        gunCreekTrips: [...new Set(sh.filter((s) => s.route === "speedys_gun_creek").map((s) => s.sailing ?? ""))].map((sailing) => ({
          boxes: sh.filter((s) => s.route === "speedys_gun_creek" && (s.sailing ?? "") === sailing).reduce((n, s) => n + s.estBoxes, 0),
          before: earlier
            .filter((v) => v.status !== "removed" && v.shipment.route === "speedys_gun_creek" && v.shipment.deliveryDate === deliveryDate && (v.shipment.sailing ?? "") === sailing)
            .reduce((n, v) => n + (v.boxesPacked ?? v.shipment.estBoxes), 0),
        })),
        speedysBoxes: speedysSh.reduce((n, s) => n + s.estBoxes, 0),
        speedysHeavyBoxes: speedysSh.reduce((n, s) => n + s.estHeavyBoxes, 0),
      }),
    };
  });
}

export const routeLabel: Record<PlannedShipment["route"], string> = {
  speedys_gun_creek: "Ferry to Gun Creek",
  speedys_spanish_town: "Ferry to Spanish Town",
  barge: "Trellis Bay barge",
  vendor_delivers: "Vendor delivers on Virgin Gorda",
};

export interface MinimumShortfall {
  vendorId: string;
  vendorName: string;
  minimum: number;
  goods: number;
  missing: number;
}

/** Vendors whose order is below their minimum. An order with any shortfall can't be sent. */
export function minimumShortfalls(shipments: PlannedShipment[], vendors: Vendor[]): MinimumShortfall[] {
  return shipments
    .filter((s) => !s.excluded)
    .flatMap((s) => {
      const v = vendors.find((x) => x.id === s.vendorId);
      if (!v || v.minimumOrder <= 0 || s.goods >= v.minimumOrder) return [];
      return [{ vendorId: v.id, vendorName: v.name, minimum: v.minimumOrder, goods: s.goods, missing: cents(v.minimumOrder - s.goods) }];
    });
}
