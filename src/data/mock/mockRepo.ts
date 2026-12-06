// Dummy-data MarketRepo: the real business logic (core/service) on a browser store.
// Orders live in localStorage so the buyer, vendor, team and driver screens share one demo.
import { createMarketService } from "../core/service";
import { inTour } from "@/lib/supabase";
import type { DB, Store } from "../core/store";
import type { MarketRepo } from "../repo";
import { demoCards, mockProcessor } from "./cardProcessor";
import { products, properties, vendors } from "./seed";

const DEMO_KEY = "mbvi-dev-v5"; // bump when the stored shape changes
// The walkthrough keeps its example data apart: never mixed with the demo, and its order numbers (MB-9001…)
// can't be confused with real ones on the live app.
const TOUR_STORE_KEY = "mbvi-tour-v1";
const key = () => (inTour() ? TOUR_STORE_KEY : DEMO_KEY);

// Demo: every property has a working card except CocoMaya, whose card declines (to show failed charges).
const empty = (): DB => ({
  nextOrderNo: inTour() ? 9001 : 3001, orders: [], vendorOrders: [], problems: [],
  cards: Object.fromEntries(properties.map((p) => [p.id, p.id === "cocomaya" ? demoCards.declining : demoCards.good])),
  cardCharges: [], payRuns: [],
});
const listeners = new Set<() => void>();
const memory = new Map<string, DB>();

function read(): DB {
  const k = key();
  if (typeof window === "undefined") return memory.get(k) ?? memory.set(k, empty()).get(k)!;
  try {
    const raw = window.localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as DB) : empty();
  } catch {
    return memory.get(k) ?? memory.set(k, empty()).get(k)!;
  }
}

function write(db: DB) {
  memory.set(key(), db);
  try {
    window.localStorage.setItem(key(), JSON.stringify(db));
  } catch {
    /* storage unavailable — keep in memory */
  }
  listeners.forEach((fn) => fn());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => e.key === key() && listeners.forEach((fn) => fn()));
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
