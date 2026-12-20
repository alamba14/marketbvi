// Activity from the browser: which screen someone opens (at most once per screen every 30 minutes) and searches
// that found no product. Only on the live app, for signed-in people; fire and forget — never slows a screen.
import { activitySettings } from "@/domain/settings";
import { dataSource, inTour } from "./supabase";

const KEY = "mbvi-activity";

function device(): "phone" | "computer" {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches ? "phone" : "computer";
}

function standalone(): boolean {
  if (typeof window === "undefined") return false;
  return !!window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function sentAt(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function send(body: Record<string, unknown>) {
  void fetch("/api/activity", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, device: device(), standalone: standalone() }),
    credentials: "same-origin",
    keepalive: true,
  }).catch(() => undefined);
}

/** Write down that this screen was opened (the server turns the path into a screen name). */
export function pingScreen(path: string, now = Date.now()) {
  if (dataSource !== "supabase") return;
  // The walkthrough runs on example data: count it as the walkthrough, not as real screens.
  const p = inTour() ? "/tour" : path;
  const key = p.replace(/\/[^/]*\d[^/]*/g, "/:id");
  const seen = sentAt();
  if (now - (seen[key] ?? 0) < activitySettings.screenEveryMinutes * 60_000) return;
  seen[key] = now;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    // private mode: send anyway
  }
  send({ path: p });
}

const searched = new Set<string>();
/** A Shop search once the words settle: what people look for, and whether any product came up (once per words per visit). */
export function pingSearch(q: string, found: boolean) {
  if (dataSource !== "supabase" || inTour()) return;
  const words = q.trim().toLowerCase().replace(/\s+/g, " ");
  const key = `${found}:${words}`;
  if (words.length < 3 || searched.has(key)) return;
  searched.add(key);
  send({ search: words, found });
}
