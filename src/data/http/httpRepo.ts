// Browser MarketRepo for the real database: every call goes to /api/repo/<method>, where the server
// checks who you are and what you may do. Lists refresh after your own changes and every 15 s.
import type { MarketRepo } from "../repo";
import { catalogReads } from "./cacheable";

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
const notify = () => listeners.forEach((fn) => fn());
const isRead = (m: string) => /^(list|get)/.test(m);

/** Last answer to each catalog read (products, vendors, properties) and the catalog version it came from.
 *  When the server says "unchanged", the very same array is returned, so screens don't redraw thousands of rows. */
const kept = new Map<string, { version: string; result: unknown }>();
/** Identical reads asked at the same moment (several screens or hooks) share one request. */
const pending = new Map<string, Promise<unknown>>();

async function send(method: string, args: unknown[], key: string): Promise<unknown> {
  const known = kept.get(key)?.version;
  const res = await fetch(`/api/repo/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(known ? { args, known } : { args }),
    credentials: "same-origin",
  });
  const body = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string; version?: string; unchanged?: boolean };
  if (res.status === 401 && typeof window !== "undefined") window.location.assign("/");
  if (!res.ok) throw new Error(body.error ?? "Something went wrong");
  if (body.unchanged && kept.has(key)) return kept.get(key)!.result;
  if (body.unchanged) return send(method, args, `${key}#retry`); // nothing kept after all: ask again in full
  if (body.version && catalogReads.has(method)) kept.set(key, { version: body.version, result: body.result });
  return body.result;
}

async function call(method: string, args: unknown[]): Promise<unknown> {
  if (!isRead(method)) {
    const result = await send(method, args, "");
    notify();
    return result;
  }
  const key = `${method}:${JSON.stringify(args)}`;
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const p = send(method, args, key).finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

export const httpRepo = new Proxy({} as MarketRepo, {
  get(_t, prop: string) {
    if (prop === "subscribe") {
      return (fn: () => void) => {
        listeners.add(fn);
        if (!timer && typeof window !== "undefined") {
          timer = setInterval(notify, 15_000);
          window.addEventListener("focus", notify);
        }
        return () => {
          listeners.delete(fn);
          if (!listeners.size && timer) {
            clearInterval(timer);
            timer = null;
            window.removeEventListener("focus", notify);
          }
        };
      };
    }
    if (prop === "resetDemo") return async () => { throw new Error("Not available on the real database"); };
    if (prop === "then") return undefined; // not a promise
    return (...args: unknown[]) => call(prop, args);
  },
});
