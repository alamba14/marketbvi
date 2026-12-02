// GET /api/me → the signed-in user's name and memberships (which roles they can use).
import { NextResponse } from "next/server";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { recordSignIn } from "@/data/supabase/people";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await getCtx(serverSql);
    if (!ctx) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    // Remember everyone who signs in, so the order desk can give them access.
    if (ctx.email) await recordSignIn(serverSql(), { userId: ctx.userId, email: ctx.email, name: ctx.name });
    return NextResponse.json({ name: ctx.name, memberships: ctx.memberships });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status: 500 });
  }
}
