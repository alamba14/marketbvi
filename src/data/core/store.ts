// Where the data lives. The service loads a snapshot, applies the rules and commits
// the result; the store writes only the rows that changed (by id), in one transaction.
import type { CardCharge, CardOnFile, Order, PaymentRun, Problem, Product, Property, Vendor, VendorOrder } from "@/domain/types";

export interface DB {
  /** Local store only; the Postgres store uses a sequence (see nextOrderNo). */
  nextOrderNo: number;
  orders: Order[];
  vendorOrders: VendorOrder[];
  problems: Problem[];
  cards: Record<string, CardOnFile | null>;
  cardCharges: CardCharge[];
  payRuns: PaymentRun[];
}

export interface Catalog {
  properties: Property[];
  vendors: Vendor[];
  products: Product[];
}

export interface Store {
  load(): Promise<DB>;
  /** Persist every row that differs between before and after. */
  commit(before: DB, after: DB): Promise<void>;
  /** The next order number (MB-####). */
  nextOrderNo(db: DB): Promise<number>;
}

const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));

/** Rows added or changed between two snapshots — what a store must write. */
export function changedRows<T extends { id: string }>(before: T[], after: T[]): T[] {
  const old = byId(before);
  return after.filter((r) => {
    const o = old.get(r.id);
    return !o || (o !== r && JSON.stringify(o) !== JSON.stringify(r));
  });
}

export function changedCards(before: DB["cards"], after: DB["cards"]): [string, CardOnFile | null][] {
  return Object.entries(after).filter(([k, v]) => JSON.stringify(before[k] ?? null) !== JSON.stringify(v ?? null));
}
