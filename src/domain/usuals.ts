// "My list" (founder, 8/12): a kitchen's usual products, built from its own past orders — nothing to set up.
// Each product shows how many times it was ordered, the usual quantity and when it was last ordered.
// Pure: the shop passes in the kitchen's vendor orders and the live catalog.
import type { Product, VendorOrder } from "./types";

export interface Usual {
  productId: string;
  /** In how many deliveries it was ordered. */
  times: number;
  /** The quantity ordered most often in the last 5 deliveries (ties: the most recent). */
  usualQty: number;
  /** Delivery day it was last ordered for (yyyy-mm-dd). */
  lastDate: string;
}

const RECENT = 5;

export function usuals(vendorOrders: VendorOrder[], products: Product[]): Usual[] {
  const live = new Map(products.map((p) => [p.id, p]));
  // newest delivery first
  const vos = vendorOrders.filter((vo) => vo.status !== "removed").sort((a, b) => b.shipment.deliveryDate.localeCompare(a.shipment.deliveryDate));
  const seen = new Map<string, { qtys: number[]; lastDate: string; times: number }>();
  for (const vo of vos) {
    const inThis = new Map<string, number>();
    for (const l of vo.lines) {
      if (l.qtyOrdered <= 0) continue;
      inThis.set(l.productId, (inThis.get(l.productId) ?? 0) + l.qtyOrdered);
    }
    for (const [productId, qty] of inThis) {
      const s = seen.get(productId) ?? { qtys: [], lastDate: vo.shipment.deliveryDate, times: 0 };
      s.times++;
      if (s.qtys.length < RECENT) s.qtys.push(qty);
      seen.set(productId, s);
    }
  }
  const out: Usual[] = [];
  for (const [productId, s] of seen) {
    const p = live.get(productId);
    if (!p) continue; // no longer in the vendor's catalog
    out.push({ productId, times: s.times, usualQty: mostCommon(s.qtys), lastDate: s.lastDate });
  }
  return out.sort((a, b) => b.times - a.times || b.lastDate.localeCompare(a.lastDate));
}

/** The value seen most often; on a tie, the one seen first (the list is newest first). */
function mostCommon(qtys: number[]): number {
  let best = qtys[0];
  let bestN = 0;
  for (const q of qtys) {
    const n = qtys.filter((x) => x === q).length;
    if (n > bestN) {
      best = q;
      bestN = n;
    }
  }
  return best;
}

/** "Usually 4 · last Tuesday 01/12" style pieces, for the row under the product name. */
export function usualText(u: Usual, unit: string): string {
  return `Usually ${trim(u.usualQty)} ${plural(unit, u.usualQty)}${u.times > 1 ? ` · ordered ${u.times} times` : ""}`;
}

/** "case" → "cases" (not for lb, kg, each…). */
export function plural(unit: string, n: number): string {
  if (n === 1 || /^(lb|kg|oz|g|ml|l|each|dozen)$/i.test(unit) || /s$/.test(unit)) return unit;
  return /(ch|sh|x)$/.test(unit) ? `${unit}es` : `${unit}s`;
}

const trim = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));
