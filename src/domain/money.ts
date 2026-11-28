import { feeSettings, type FeeSettings } from "./settings";
import type { Charges } from "./types";

/** Round to the cent (half away from zero). */
export function cents(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function serviceRateFor(goods: number, s: FeeSettings = feeSettings): number {
  return goods > s.largeOrderThreshold ? s.serviceRateLarge : s.serviceRate;
}

/** max(minimum, rate × goods). One "order" = one property's goods for one delivery day, all vendors. */
export function serviceCharge(goods: number, s: FeeSettings = feeSettings): number {
  if (goods <= 0) return 0;
  return cents(Math.max(s.serviceMinimum, serviceRateFor(goods, s) * goods));
}

/** $35 up to 3 boxes + $8 per extra box, once per property per delivery day. 0 boxes → 0. */
export function gunCreekFee(boxes: number, s: FeeSettings = feeSettings): number {
  if (boxes <= 0) return 0;
  return cents(s.gunCreekBase + s.gunCreekPerExtraBox * Math.max(0, boxes - s.gunCreekIncludedBoxes));
}

/** Speedy's freight for boxes sent on Speedy's only. `heavy` is included in `boxes`. */
export function speedysFreight(boxes: number, heavy: number, s: FeeSettings = feeSettings): number {
  const h = Math.min(heavy, boxes);
  return cents(s.speedysPerBox * (boxes - h) + s.speedysPerHeavyBox * h);
}

export interface ChargeInput {
  goods: number;
  /** Boxes that go Speedy's → Gun Creek (Gun Creek fee applies). */
  gunCreekBoxes: number;
  /** All boxes on Speedy's (freight applies), and how many of them are heavy. */
  speedysBoxes: number;
  speedysHeavyBoxes: number;
}

export function computeCharges(input: ChargeInput, s: FeeSettings = feeSettings): Charges {
  const goods = cents(input.goods);
  const sc = serviceCharge(goods, s);
  const gc = gunCreekFee(input.gunCreekBoxes, s);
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
