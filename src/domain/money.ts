import { feeSettings, type FeeSettings } from "./settings";
import type { Charges } from "./types";

/** Round to the cent, half away from zero — refunds round the same way as charges. */
export function cents(n: number): number {
  const sign = n < 0 ? -1 : 1;
  const v = Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
  return v === 0 ? 0 : sign * v;
}

export function serviceRateFor(goods: number, s: FeeSettings = feeSettings): number {
  return goods > s.largeOrderThreshold ? s.serviceRateLarge : s.serviceRate;
}

/** max(minimum, rate × goods). One "order" = one property's goods for one delivery day, all vendors. */
export function serviceCharge(goods: number, s: FeeSettings = feeSettings): number {
  if (goods <= 0) return 0;
  return cents(Math.max(s.serviceMinimum, serviceRateFor(goods, s) * goods));
}

/** $35 up to 3 boxes + $8 per extra box, once per Gun Creek trip (see gunCreekShare). 0 boxes → 0. */
export function gunCreekFee(boxes: number, s: FeeSettings = feeSettings): number {
  if (boxes <= 0) return 0;
  return cents(s.gunCreekBase + s.gunCreekPerExtraBox * Math.max(0, boxes - s.gunCreekIncludedBoxes));
}

/**
 * One Gun Creek trip (one property, one day, one sailing) = one fee on all its boxes (founder, 5/12): when a
 * second order of the same property rides the same trip, it pays only what its boxes add. Earlier orders pay
 * first; `boxesBefore` = boxes of the earlier orders on that trip. A different sailing is a different trip.
 */
export function gunCreekShare(boxes: number, boxesBefore: number, s: FeeSettings = feeSettings): number {
  if (boxes <= 0) return 0;
  return cents(gunCreekFee(boxesBefore + boxes, s) - gunCreekFee(boxesBefore, s));
}

/** Speedy's freight for boxes sent on Speedy's only. `heavy` is included in `boxes`. */
export function speedysFreight(boxes: number, heavy: number, s: FeeSettings = feeSettings): number {
  const h = Math.min(heavy, boxes);
  return cents(s.speedysPerBox * (boxes - h) + s.speedysPerHeavyBox * h);
}

export interface ChargeInput {
  goods: number;
  /** Boxes that go Speedy's → Gun Creek (Gun Creek fee applies), as one trip. */
  gunCreekBoxes: number;
  /** Or per trip (sailing), with the boxes earlier orders already put on it: replaces gunCreekBoxes. */
  gunCreekTrips?: { boxes: number; before: number }[];
  /** All boxes on Speedy's (freight applies), and how many of them are heavy. */
  speedysBoxes: number;
  speedysHeavyBoxes: number;
}

export function computeCharges(input: ChargeInput, s: FeeSettings = feeSettings): Charges {
  const goods = cents(input.goods);
  const sc = serviceCharge(goods, s);
  const gc = input.gunCreekTrips
    ? cents(input.gunCreekTrips.reduce((n, t) => n + gunCreekShare(t.boxes, t.before, s), 0))
    : gunCreekFee(input.gunCreekBoxes, s);
  const fr = speedysFreight(input.speedysBoxes, input.speedysHeavyBoxes, s);
  const subtotal = cents(sc + gc + fr);
  const cardFee = cents(subtotal * s.cardFeeRate);
  return {
    goods,
    serviceRate: goods > 0 ? serviceRateFor(goods, s) : 0,
    serviceCharge: sc,
    gunCreek: gc,
    freight: fr,
    subtotal,
    cardFee,
    total: cents(subtotal + cardFee),
  };
}

export function usd(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export interface Adjustment {
  /** Service charge the delivered value should have paid. */
  serviceDue: number;
  /** Service charge already charged (order charge + earlier adjustments). */
  serviceCharged: number;
  serviceDelta: number;
  cardFee: number;
  /** Negative = refund to the card, positive = top-up. */
  total: number;
}

/**
 * Weekly adjustment for one order-day (brief §3.4 / E9-4): recalculate the service charge on the
 * delivered value after approved credits, minus what was already charged, plus its card fee.
 * Logistics is never adjusted for shorts or credits.
 */
export function serviceAdjustment(deliveredGoods: number, serviceCharged: number, s: FeeSettings = feeSettings): Adjustment {
  const serviceDue = serviceCharge(deliveredGoods, s);
  const serviceDelta = cents(serviceDue - serviceCharged);
  const cardFee = cents(serviceDelta * s.cardFeeRate);
  return { serviceDue, serviceCharged, serviceDelta, cardFee, total: cents(serviceDelta + cardFee) };
}
