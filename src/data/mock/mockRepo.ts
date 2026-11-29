// Dummy-data MarketRepo: the real business logic (core/service) on a browser store.
// Orders live in localStorage so the buyer, vendor, team and driver screens share one demo.
import { createMarketService } from "../core/service";
import type { DB, Store } from "../core/store";
import type { MarketRepo } from "../repo";
import { demoCards, mockProcessor } from "./cardProcessor";
import { products, properties, vendors } from "./seed";

const KEY = "mbvi-dev-v5"; // bump when the stored shape changes

// Demo: every property has a working card except CocoMaya, whose card declines (to show failed charges).
const empty = (): DB => ({
  nextOrderNo: 3001, orders: [], vendorOrders: [], problems: [],
  cards: Object.fromEntries(properties.map((p) => [p.id, p.id === "cocomaya" ? demoCards.declining : demoCards.good])),
  cardCharges: [], payRuns: [],
});
const listeners = new Set<() => void>();
let memory: DB | null = null;

function read(): DB {
  if (typeof window === "undefined") return memory ?? (memory = empty());
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as DB) : empty();
  } catch {
    return memory ?? (memory = empty());
  }
}

function write(db: DB) {
  memory = db;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage unavailable — keep in memory */
  }
  listeners.forEach((fn) => fn());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => e.key === KEY && listeners.forEach((fn) => fn()));
}

/** Browser store: whole snapshot in localStorage (fine for a demo). */
export const localStore: Store = {
  async load() {
    return read();
  },
  async commit(_before, after) {
    write(after);
  },
  async nextOrderNo(db) {
    return db.nextOrderNo;
  },
};

export const mockRepo: MarketRepo = {
  ...createMarketService(localStore, { properties, vendors, products }, mockProcessor),
  async resetDemo() {
    write(empty());
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
