// Server-side Supabase client: reads the signed-in user from the request's cookies (and refreshes them).
// Kept apart from src/lib/supabase.ts so the browser never bundles it.
import { createServerClient } from "@supabase/ssr";
import { env } from "./supabase";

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
