// Supabase clients. Browser: sign-in and session (loaded only when first needed: the Supabase library is ~70 KB
// gzipped, which every screen used to download up front). Server: src/lib/supabaseServer.ts.
import type { SupabaseClient } from "@supabase/supabase-js";

export const dataSource = (process.env.NEXT_PUBLIC_DATA_SOURCE ?? "mock") as "mock" | "supabase";

/** "How an order moves" walkthrough on the real screens: while it runs, this browser uses the example data
 *  (the demo store, kept in this browser only) instead of the live database. See src/components/demo/tour.ts. */
export const TOUR_KEY = "mbvi-tour";
/** Unused this long, the walkthrough is over (QA 25/12: it never ended, and a chef came back to example data). */
export const TOUR_IDLE_MS = 2 * 60 * 60 * 1000;
export function inTour(): boolean {
  try {
    if (typeof window === "undefined") return false;
    const raw = window.localStorage.getItem(TOUR_KEY);
    if (!raw) return false;
    const at = (JSON.parse(raw) as { at?: number }).at;
    // Too old (or saved before the time was kept): live data again; the walkthrough bar gives back their sign-in.
    return !!at && Date.now() - at <= TOUR_IDLE_MS;
  } catch {
    return false;
  }
}
/** Where the browser's data comes from right now: the live database, or example data (demo, or the walkthrough). */
export const activeSource = (): "mock" | "supabase" => (dataSource === "supabase" && inTour() ? "mock" : dataSource);

export function env() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY)");
  return { url, key };
}

let browser: Promise<SupabaseClient> | null = null;
export function supabaseBrowser(): Promise<SupabaseClient> {
  const { url, key } = env();
  browser ??= import("@supabase/ssr").then(({ createBrowserClient }) => createBrowserClient(url, key));
  return browser;
}
