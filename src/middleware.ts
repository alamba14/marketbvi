// Keeps the Supabase session cookie fresh on every page request (real-database mode only).
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(req: NextRequest) {
  if (process.env.NEXT_PUBLIC_DATA_SOURCE !== "supabase") return NextResponse.next();
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  await supabase.auth.getUser();
  return res;
}

// Not for /api: every API route checks the user itself (getCtx / supabaseServer), which refreshes the session
// cookie there, so a second sign-in check here only added a round trip to Supabase Auth from the edge to every
// call (18/12 speed audit). Not for files either (videos, icons, photos, PDF handouts): no session needed.
export const config = {
  matcher: ["/((?!_next/static|_next/image|api/|favicon.ico|icons/|videos/|sw.js|offline.html|manifest.webmanifest|.*\\.(?:mp4|pdf|jpg|jpeg|png|svg|webp|ico|txt|js|css)$).*)"],
};
