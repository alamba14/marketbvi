// Browser MarketRepo for the real database: every call goes to /api/repo/<method>, where the server
// checks who you are and what you may do. Lists refresh after your own changes and every 15 s.
import type { MarketRepo } from "../repo";

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
const notify = () => listeners.forEach((fn) => fn());
const isRead = (m: string) => /^(list|get)/.test(m);

async function call(method: string, args: unknown[]): Promise<unknown> {
  const res = await fetch(`/api/repo/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ args }),
    credentials: "same-origin",
  });
  const body = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string };
  if (res.status === 401 && typeof window !== "undefined") window.location.assign("/");
  if (!res.ok) throw new Error(body.error ?? "Something went wrong");
  if (!isRead(method)) notify();
  return body.result;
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
