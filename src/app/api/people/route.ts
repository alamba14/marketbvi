// People and access, for MarketBVI admins only.
// GET → everyone who has signed in, with their roles. POST {userId, role, propertyId?, vendorId?} → give a role.
// PATCH {userId, phone, channel} → phone for text alerts. DELETE ?membership=<id> → take a role away (never the last admin).
import { NextResponse, type NextRequest } from "next/server";
import { grant, listPeople, revoke, setContact, type Person, type Role } from "@/data/supabase/people";
import { getCtx } from "@/server/context";
import { hasTwoStep } from "@/server/permissions";
import { serverSql } from "@/server/db";

export const dynamic = "force-dynamic";

async function admin() {
  const ctx = await getCtx(serverSql);
  if (!ctx) return { error: NextResponse.json({ error: "Please sign in" }, { status: 401 }) };
  if (!ctx.memberships.some((m) => m.role === "admin")) return { error: NextResponse.json({ error: "Only MarketBVI admins can manage people" }, { status: 403 }) };
  if (!hasTwoStep(ctx)) return { error: NextResponse.json({ error: "Type your two-step code first." }, { status: 403 }) };
  return { ctx };
}

const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status: 400 });

export async function GET() {
  const a = await admin();
  if (a.error) return a.error;
  try {
    return NextResponse.json(await listPeople(serverSql()));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  const a = await admin();
  if (a.error) return a.error;
  try {
    const b = (await req.json()) as { userId: string; role: Role; propertyId?: string; vendorId?: string };
    await grant(serverSql(), b);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const a = await admin();
  if (a.error) return a.error;
  try {
    const id = req.nextUrl.searchParams.get("membership");
    if (!id) throw new Error("Which role?");
    await revoke(serverSql(), id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: NextRequest) {
  const a = await admin();
  if (a.error) return a.error;
  try {
    const b = (await req.json()) as { userId: string; phone: string; channel: Person["alertChannel"] };
    await setContact(serverSql(), b);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
