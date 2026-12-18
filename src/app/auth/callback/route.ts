// Google sign-in lands here: swap the one-time code for a session cookie, then go home.
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabaseServer";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const code = params.get("code");
  const home = new URL("/", req.nextUrl.origin);
  // Google or Supabase refused (e.g. the Google app is still in testing): pass the reason on to the sign-in screen.
  const refused = params.get("error_description") ?? params.get("error");
  if (refused) home.searchParams.set("error_description", refused);
  if (!code) return NextResponse.redirect(home);
  const { error } = await supabaseServer(await cookies()).auth.exchangeCodeForSession(code);
  if (error) home.searchParams.set("error_description", error.message);
  return NextResponse.redirect(home);
}
