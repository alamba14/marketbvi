// Supabase clients. Browser: sign-in and session (loaded only when first needed: the Supabase library is ~70 KB
// gzipped, which every screen used to download up front). Server: src/lib/supabaseServer.ts.
import type { SupabaseClient } from "@supabase/supabase-js";

export const dataSource = (process.env.NEXT_PUBLIC_DATA_SOURCE ?? "mock") as "mock" | "supabase";

/** "How an order moves" walkthrough on the real screens: while it runs, this browser uses the example data
 *  (the demo store, kept in this browser only) instead of the live database. See src/components/demo/tour.ts. */
export const TOUR_KEY = "mbvi-tour";
export function inTour(): boolean {
  try {
    return typeof window !== "undefined" && !!window.localStorage.getItem(TOUR_KEY);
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
