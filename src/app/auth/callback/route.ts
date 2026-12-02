// Google sign-in lands here: swap the one-time code for a session cookie, then go home.
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const home = new URL("/", req.nextUrl.origin);
  if (!code) return NextResponse.redirect(home);
  const { error } = await supabaseServer(await cookies()).auth.exchangeCodeForSession(code);
  if (error) home.searchParams.set("signin", "failed");
  return NextResponse.redirect(home);
}
