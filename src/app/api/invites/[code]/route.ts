// One invite. GET (anyone with the link) → what it's for, or why it can't be used.
// POST (signed in) → use it: the person gets the role on the invite.
import { NextResponse, type NextRequest } from "next/server";
import { inviteInfo, redeemInvite } from "@/data/supabase/invites";
import { recordSignIn } from "@/data/supabase/people";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return NextResponse.json(await inviteInfo(serverSql(), code));
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ctx = await getCtx(serverSql);
  if (!ctx) return NextResponse.json({ error: "Please sign in first" }, { status: 401 });
  try {
    await recordSignIn(serverSql(), { userId: ctx.userId, email: ctx.email ?? "", name: ctx.name });
    return NextResponse.json({ joined: await redeemInvite(serverSql(), code, ctx.userId) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't use this invite" }, { status: 400 });
  }
}
