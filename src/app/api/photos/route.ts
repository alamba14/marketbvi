// Photos by name, MarketBVI admins only. GET → open suggestions and progress; POST { productId, right } → answer.
import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { answerSuggestion, listSuggestions } from "@/server/photoSuggest";

export const dynamic = "force-dynamic";

async function admin() {
  const ctx = await getCtx(serverSql);
  if (!ctx) return { error: NextResponse.json({ error: "Please sign in" }, { status: 401 }) };
  if (!ctx.memberships.some((m) => m.role === "admin")) return { error: NextResponse.json({ error: "Only MarketBVI admins can review photos" }, { status: 403 }) };
  return { ctx };
}

export async function GET() {
  const a = await admin();
  if (a.error) return a.error;
  return NextResponse.json(await listSuggestions(serverSql()));
}

export async function POST(req: NextRequest) {
  const a = await admin();
  if (a.error) return a.error;
  const { productId, right } = (await req.json()) as { productId?: string; right?: boolean };
  if (!productId || typeof right !== "boolean") return NextResponse.json({ error: "Say which product and right or wrong" }, { status: 400 });
  const r = await answerSuggestion(serverSql(), productId, right, a.ctx.userId);
  return "error" in r ? NextResponse.json(r, { status: 409 }) : NextResponse.json(r);
}
