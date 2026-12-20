// Purchase orders (founder, 15/12): one number the kitchen's accounts, the vendor and MarketBVI all use.
// Each vendor's part of an order (MB-3001-MF) gets the kitchen's PO number: MarketBVI's, the kitchen's own series
// (IKG-1042, IKG-1043 …) or the number a chef types from the kitchen's own system. Pure: numbers, the PO and its CSV.
import { lineToSend } from "./answers";
import { formatDay, formatTimestamp } from "./dates";
import { usd } from "./money";
import { qtyUnit } from "./words";
import type { PoSetup, Product, Property, Vendor, VendorOrder } from "./types";

export const DEFAULT_PO: PoSetup = { mode: "marketbvi", prefix: "", start: 1 };

/** The PO number everyone sees for a vendor order. */
export const poNumber = (vo: Pick<VendorOrder, "id" | "poNumber">) => vo.poNumber ?? vo.id;

/** Checks a kitchen's PO setup; throws the first problem in plain words. */
export function checkPoSetup(po: PoSetup | undefined): PoSetup {
  const p = { ...DEFAULT_PO, ...po };
  const prefix = p.prefix.trim().toUpperCase();
  if (!["marketbvi", "series", "chef"].includes(p.mode)) throw new Error("Pick how they number purchase orders");
  if (p.mode === "series") {
    if (!/^[A-Z0-9][A-Z0-9-/]{0,11}$/.test(prefix)) throw new Error("Their PO prefix is up to 12 letters or numbers, like IKG-");
    if (!Number.isInteger(p.start) || p.start < 1 || p.start > 99_999_999) throw new Error("The next PO number is a whole number, like 1042");
  }
  return { mode: p.mode, prefix: p.mode === "series" ? prefix : "", start: p.mode === "series" ? p.start : 1 };
}

/**
 * PO numbers for the vendor orders of a new order, in order. Series: the next numbers after the highest this kitchen
 * has used (never reused, even if an order is removed). Chef: the typed number, with the vendor's code when the order
 * goes to more than one vendor (PO 4471 → 4471-MF, 4471-KM). MarketBVI: none (the vendor order id is the PO).
 */
export function poNumbersFor(property: Property, voIds: { id: string; vendorShort: string }[], earlier: VendorOrder[], typed?: string): (string | undefined)[] {
  const po = property.po ?? DEFAULT_PO;
  if (po.mode === "series") {
    const used = earlier
      .filter((v) => v.propertyId === property.id && v.poNumber?.startsWith(po.prefix))
      .map((v) => Number(v.poNumber!.slice(po.prefix.length)))
      .filter((n) => Number.isInteger(n));
    const next = Math.max(po.start, ...used.map((n) => n + 1));
    return voIds.map((_, i) => `${po.prefix}${next + i}`);
  }
  if (po.mode === "chef") {
    const t = (typed ?? "").trim();
    if (!t) throw new Error("Add your PO number from your own system before sending");
    if (t.length > 30) throw new Error("That PO number is too long (30 characters at most)");
    return voIds.map((v) => (voIds.length === 1 ? t : `${t}-${v.vendorShort}`));
  }
  return voIds.map(() => undefined);
}

export interface PoLine {
  code: string;
  item: string;
  pack: string;
  qty: number;
  unit: string;
  price: number;
  total: number;
}

export interface PoDocument {
  number: string;
  ref: string;
  status: "Sent to vendor" | "Confirmed by vendor" | "Removed";
  orderedAt: string;
  buyer: string;
  vendor: string;
  account: string;
  delivery: string;
  lines: PoLine[];
  goods: number;
}

/** The PO as the kitchen files it: the vendor's item codes, confirmed quantities and prices once confirmed. */
export function poDocument(vo: VendorOrder, property: Property, vendor: Vendor, products: Product[], placedAt: string): PoDocument {
  const confirmed = vo.confirmedAt !== null;
  const lines: PoLine[] = vo.lines
    .map((l) => {
      const s = lineToSend(l); // after the vendor's confirmation and the kitchen's answers
      const swapped = l.change?.kind === "swap" && s.qty > 0;
      const code = products.find((p) => p.id === (swapped && l.change?.kind === "swap" ? l.change.productId : l.productId))?.sku ?? "";
      return { code, item: s.name, pack: swapped && l.change?.kind === "swap" ? l.change.pack : l.pack, qty: s.qty, unit: s.unit, price: s.price, total: Math.round(s.qty * s.price * 100) / 100 };
    })
    .filter((l) => l.qty > 0);
  return {
    number: poNumber(vo),
    ref: vo.id,
    status: vo.status === "removed" ? "Removed" : confirmed ? "Confirmed by vendor" : "Sent to vendor",
    orderedAt: formatTimestamp(placedAt),
    buyer: property.name,
    vendor: vendor.name,
    account: vendor.customerNumbers?.[property.id] ?? "",
    delivery: formatDay(vo.shipment.deliveryDate),
    lines,
    goods: Math.round(lines.reduce((n, l) => n + l.total, 0) * 100) / 100,
  };
}

const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;

/** One row per line, with the PO's header on every row, ready for an accounting import. */
export function poCsv(d: PoDocument): string {
  const head = ["PO number", "MarketBVI ref", "Status", "Ordered", "Buyer", "Vendor", "Vendor account", "Delivery", "Item code", "Item", "Pack", "Qty", "Unit", "Unit price", "Line total"];
  const rows = d.lines.map((l) => [d.number, d.ref, d.status, d.orderedAt, d.buyer, d.vendor, d.account, d.delivery, l.code, l.item, l.pack, l.qty, l.unit, l.price.toFixed(2), l.total.toFixed(2)]);
  return [head, ...rows].map((r) => r.map(q).join(",")).join("\n") + "\n";
}

export const poTotalText = (d: PoDocument) => usd(d.goods);

/**
 * The order as an email to the vendor and everyone they copy (founder 20/12: Sea World wants Anthony, JR and Nesta to
 * get every order). The app sends no email itself: the order desk opens this in its own mail app and sends it.
 */
export function orderEmailLink(vo: VendorOrder, vendor: Pick<Vendor, "name" | "orderEmail" | "orderCc" | "customerNumbers">, propertyName: string, drop: string, confirmBy: string): string | null {
  if (!vendor.orderEmail) return null;
  const po = poNumber(vo);
  const account = vendor.customerNumbers?.[vo.propertyId];
  const live = vo.lines.filter((l) => l.qtyOrdered > 0);
  const body = [
    `PO ${po} for ${propertyName}`,
    `Delivery ${formatDay(vo.shipment.deliveryDate)}: drop at ${drop}${account ? ` · your account ${account}` : ""}`,
    "",
    ...live.map((l) => `${qtyUnit(l.qtyOrdered, l.unit)}  ${l.name}${l.pack ? ` (${l.pack})` : ""}`),
    ...(vo.note ? ["", `Note from the kitchen: ${vo.note}`] : []),
    "",
    `Please confirm by ${confirmBy} in the MarketBVI app, or reply to this email.`,
    `Please quote PO ${po} on your invoice.`,
    "",
    "MarketBVI order desk",
  ].join("\n");
  const q = [
    ...(vendor.orderCc?.length ? [`cc=${encodeURIComponent(vendor.orderCc.join(","))}`] : []),
    `subject=${encodeURIComponent(`MarketBVI order PO ${po} · ${propertyName} · ${formatDay(vo.shipment.deliveryDate)}`)}`,
    `body=${encodeURIComponent(body)}`,
  ].join("&");
  return `mailto:${encodeURIComponent(vendor.orderEmail)}?${q}`;
}
