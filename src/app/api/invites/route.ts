// QR invites for MarketBVI admins (two-step code). GET → list; POST {role, propertyId?, vendorId?, label? (their name), phone?, email?, days?, maxUses?} → create;
// DELETE ?code= → cancel.
import { NextResponse, type NextRequest } from "next/server";
import { createInvite, listInvites, revokeInvite } from "@/data/supabase/invites";
import type { Role } from "@/data/supabase/people";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { hasTwoStep } from "@/server/permissions";

export const dynamic = "force-dynamic";

async function admin() {
  const ctx = await getCtx(serverSql);
  if (!ctx) return { error: NextResponse.json({ error: "Please sign in" }, { status: 401 }) };
  if (!ctx.memberships.some((m) => m.role === "admin")) return { error: NextResponse.json({ error: "Only MarketBVI admins" }, { status: 403 }) };
  if (!hasTwoStep(ctx)) return { error: NextResponse.json({ error: "Type your two-step code first." }, { status: 403 }) };
  return { ctx };
}
const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status: 400 });

export async function GET() {
  const a = await admin();
  if (a.error) return a.error;
  return NextResponse.json({ invites: await listInvites(serverSql()) });
}

export async function POST(req: NextRequest) {
  const a = await admin();
  if (a.error) return a.error;
  try {
    const b = (await req.json()) as { role: Role; propertyId?: string; vendorId?: string; label?: string; phone?: string; email?: string; days?: number; maxUses?: number };
    return NextResponse.json({ invite: await createInvite(serverSql(), { ...b, createdBy: a.ctx!.userId }) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const a = await admin();
  if (a.error) return a.error;
  const code = req.nextUrl.searchParams.get("code");
  if (code) await revokeInvite(serverSql(), code);
  return NextResponse.json({ ok: true });
}
