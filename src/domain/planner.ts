// The delivery planner. The buyer picks a day; this decides, per vendor,
// which day it really arrives, how it travels and what it costs.
// Rules: docs/SCOPE.md and the developer brief §2.4.
import { addDays, formatDay, formatTime, todayISO, tortolaInstant, weekdayOf, eveningBefore } from "./dates";
import { computeCharges, cents } from "./money";
import { barge, plannerSettings, publicHolidays, speedys } from "./settings";
import type { CartLine, DayCharges, PlannedShipment, Product, Property, Vendor, VendorOrder } from "./types";

type Settings = typeof plannerSettings;

/** First delivery day (never Sunday) whose 6 pm cutoff hasn't passed. Monday's cutoff is Saturday. */
export function earliestDeliveryDate(now: Date = new Date(), s: Settings = plannerSettings): string {
  let d = addDays(todayISO(now), 1);
  while (weekdayOf(d) === 0 || now >= orderCutoff(d, s)) d = addDays(d, 1);
  return d;
}

/** Delivery days offered as chips: Mon–Sat (Speedy's cargo days), starting at the earliest date. */
export function deliveryDayOptions(now: Date = new Date(), count = 6): string[] {
  const out: string[] = [];
  let d = earliestDeliveryDate(now);
  while (out.length < count) {
    if (weekdayOf(d) !== 0) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

/** Cutoff for a delivery day: 6 pm the evening before (Saturday for Monday). */
export function orderCutoff(deliveryDate: string, s: Settings = plannerSettings): Date {
  return tortolaInstant(eveningBefore(deliveryDate), s.orderCutoff);
}

/** BVI public holiday on this day ("Christmas Day"), or null. */
export const holidayOn = (iso: string): string | null => publicHolidays[iso] ?? null;

/** Does this vendor deliver on this day? Its delivery days, minus public holidays if it closes on them. */
export const vendorDelivers = (vendor: Vendor, iso: string): boolean =>
  vendor.deliveryDays.includes(weekdayOf(iso)) && !(vendor.closedOnHolidays && holidayOn(iso));

/**
 * When kitchens must send their order to this vendor for a delivery day: the vendor's own deadline
 * (its rule, on its last order day) less the order desk's send buffer — never later than MarketBVI's own cutoff.
 * A vendor with no rule closes at MarketBVI's cutoff.
 */
export function vendorCutoff(vendor: Vendor, deliveryDate: string, s: Settings = plannerSettings): Date {
  const ours = orderCutoff(deliveryDate, s);
  const rule = vendor.orderRule;
  if (!rule || !rule.orderDays.length) return ours;
  let day = addDays(deliveryDate, -Math.max(0, rule.daysBefore));
  for (let i = 0; i < 14 && (!rule.orderDays.includes(weekdayOf(day)) || (vendor.closedOnHolidays && holidayOn(day))); i++) day = addDays(day, -1);
  const theirs = new Date(tortolaInstant(day, rule.cutoff).getTime() - s.vendorSendBufferMinutes * 60_000);
  return theirs < ours ? theirs : ours;
}

/** "Monday 14/12, 12:00 pm" — when a vendor's orders for a day close, in words. */
export function vendorCutoffText(vendor: Vendor, deliveryDate: string, s: Settings = plannerSettings): string {
  const at = vendorCutoff(vendor, deliveryDate, s);
  return `${formatDay(todayISO(at))}, ${formatTime(at)}`;
}

export function vendorConfirmBy(deliveryDate: string, s: Settings = plannerSettings): Date {
  return tortolaInstant(eveningBefore(deliveryDate), s.vendorConfirmBy);
}

export function estimateBoxes(goods: number, s: Settings = plannerSettings): number {
  return goods <= 0 ? 0 : Math.max(1, Math.ceil(goods / s.boxValue));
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
  const byVendor = new Map<string, { goods: number; heavyLines: number }>();
  for (const line of lines) {
    const p = productById.get(line.productId);
    if (!p || line.qty <= 0) continue;
    const v = byVendor.get(p.vendorId) ?? { goods: 0, heavyLines: 0 };
    v.goods = cents(v.goods + p.price * line.qty);
    if (p.heavy) v.heavyLines += 1;
    byVendor.set(p.vendorId, v);
  }

  const totalEstBoxes = [...byVendor.values()].reduce((n, v) => n + estimateBoxes(v.goods, settings), 0);
  const isBargeDay = (iso: string) => property.bargeDays.includes(weekdayOf(iso));
  const useBarge = isBargeDay(requestedDate) && totalEstBoxes > settings.bargeThresholdBoxes;

  const shipments: PlannedShipment[] = [];
  for (const vendor of vendors) {
    const v = byVendor.get(vendor.id);
    if (!v) continue;
    const estBoxes = estimateBoxes(v.goods, settings);
    const estHeavyBoxes = Math.min(estBoxes, v.heavyLines);
    const canSpeedys = vendor.dropPoints.includes("speedys_road_town");
    const canBarge = vendor.dropPoints.includes("trellis_bay_barge");

    const base = { vendorId: vendor.id, estBoxes, estHeavyBoxes, goods: v.goods };

    if (!canSpeedys && (!canBarge || property.bargeDays.length === 0)) {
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

    // Why the asked day doesn't work for this vendor (the note says so when it moves).
    const closedFor = (day: string) => !!now && now >= vendorCutoff(vendor, day, settings);
    const askedWeekday = formatDay(requestedDate).split(" ")[0];
    const why =
      vendor.deliveryDays.includes(weekdayOf(requestedDate)) && vendor.closedOnHolidays && holidayOn(requestedDate)
        ? `${vendor.name} is closed for ${holidayOn(requestedDate)}`
        : vendorDelivers(vendor, requestedDate) && closedFor(requestedDate)
          ? `${vendor.name}'s orders for ${askedWeekday} closed ${vendorCutoffText(vendor, requestedDate, settings)}`
          : null;

    let placed = false;
    for (let i = 0; i < settings.lookaheadDays && !placed; i++) {
      const day = addDays(requestedDate, i);
      if (weekdayOf(day) === 0 || !vendorDelivers(vendor, day) || closedFor(day)) continue;

      let route: "barge" | "speedys" | null = null;
      if (i === 0 && useBarge && canBarge) route = "barge";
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

      if (route === "barge") {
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
    const speedysSh = sh.filter((s) => s.route !== "barge");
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
  speedys_gun_creek: "Speedy's → Gun Creek",
  speedys_spanish_town: "Speedy's → Spanish Town",
  barge: "Trellis Bay barge",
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
