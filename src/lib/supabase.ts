// Supabase clients. Browser: sign-in and session. Server: read the signed-in user from cookies.
import { createBrowserClient, createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

export const dataSource = (process.env.NEXT_PUBLIC_DATA_SOURCE ?? "mock") as "mock" | "supabase";

function env() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY)");
  return { url, key };
}

let browser: SupabaseClient | null = null;
export function supabaseBrowser(): SupabaseClient {
  const { url, key } = env();
  browser ??= createBrowserClient(url, key);
  return browser;
}

type CookieStore = { getAll(): { name: string; value: string }[]; set(name: string, value: string, options?: object): void };
export function supabaseServer(cookies: CookieStore) {
  const { url, key } = env();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookies.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookies.set(name, value, options));
        } catch {
          /* called from a server component: middleware refreshes the session */
        }
      },
    },
  });
}
