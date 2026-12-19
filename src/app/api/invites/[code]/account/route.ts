// No Google account: create your own email + password login with the invite, and get its role in the same step.
// POST {name, email, password}. Only a valid invite can create a login (public sign-up stays off).
import { NextResponse, type NextRequest } from "next/server";
import { createInvitedLogin, inviteInfo, redeemInvite } from "@/data/supabase/invites";
import { recordSignIn } from "@/data/supabase/people";
import { serverSql } from "@/server/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
  let b: { name?: string; email?: string; password?: string };
  try {
    b = await req.json();
  } catch {
    return fail("Fill in your name, email and a password.");
  }
  const name = (b.name ?? "").trim().slice(0, 80);
  const email = (b.email ?? "").trim().toLowerCase();
  const password = b.password ?? "";
  if (!name) return fail("Type your name.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Check your email address.");
  if (password.length < 8) return fail("Choose a password of at least 8 characters.");
  if (password.length > 72) return fail("Choose a shorter password (72 characters at most).");
  const sql = serverSql();
  const info = await inviteInfo(sql, code);
  if (!info.ok) return fail(info.why);
  try {
    // One transaction: never a login without its role, or a used invite without a login.
    const joined = await sql.transaction(async (tx) => {
      const userId = await createInvitedLogin(tx, { code, email, password, name });
      await recordSignIn(tx, { userId, email, name });
      return redeemInvite(tx, code, userId);
    });
    return NextResponse.json({ joined });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (/email taken/.test(m)) return fail("This email already has a MarketBVI login. Sign in with it, then open this invite again.", 409);
    if (/invite not valid/.test(m)) return fail("This invite can't be used any more. Ask MarketBVI for a new one.");
    return fail(m && !/[_.]/.test(m) ? m : "Couldn't create your login. Try again, or ask MarketBVI.", 500);
  }
}
