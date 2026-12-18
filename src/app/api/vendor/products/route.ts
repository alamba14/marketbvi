// A vendor's own products (founder, 8/12). GET ?vendorId=…[&format=csv] → list or spreadsheet.
// POST { vendorId, action } → change | add | remove | sheet (preview) | applySheet.
// Who: the vendor's office (everything), its packing staff (stock only), MarketBVI's order desk and admins (to help).
import { NextResponse, type NextRequest } from "next/server";
import { checkFields, newProduct, planSheet, slug, toSheet, type ProductFields } from "@/domain/vendorSheet";
import { applyVendorPlan, changeOne, removeOne, vendorProducts } from "@/data/supabase/vendorProducts";
import type { Category, Product } from "@/domain/types";
import { getCtx } from "@/server/context";
import { serverSql } from "@/server/db";
import { productAccess as access } from "@/server/vendorAccess";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });
const CATEGORIES: Category[] = ["produce", "meat", "seafood", "dairy", "dry", "bakery", "beverage", "wine_spirits", "frozen", "supplies"];

/** Only the fields a vendor may send, cleaned. */
function cleanFields(x: unknown): Partial<ProductFields> {
  const o = (x ?? {}) as Record<string, unknown>;
  const f: Partial<ProductFields> = {};
  if (typeof o.name === "string") f.name = o.name.trim();
  if (typeof o.pack === "string") f.pack = o.pack.trim();
  if (typeof o.unit === "string") f.unit = o.unit.trim().toLowerCase();
  if (typeof o.price === "number" || typeof o.price === "string") f.price = Math.round(Number(o.price) * 100) / 100;
  if (typeof o.category === "string" && CATEGORIES.includes(o.category as Category)) f.category = o.category as Category;
  if (o.availability === "in" || o.availability === "low" || o.availability === "out") f.availability = o.availability;
  return f;
}

async function vendorOf(vendorId: string) {
  const [v] = await serverSql().query<{ id: string; short: string; name: string }>("select id, short, name from vendors where id = $1", [vendorId]);
  return v;
}

export async function GET(req: NextRequest) {
  const ctx = await getCtx(serverSql);
  if (!ctx) return err("Please sign in", 401);
  const vendorId = req.nextUrl.searchParams.get("vendorId") ?? "";
  if (!access(ctx, vendorId)) return err("Not your vendor", 403);
  const v = await vendorOf(vendorId);
  if (!v) return err("Unknown vendor", 404);
  const products = await vendorProducts(serverSql(), vendorId);
  if (req.nextUrl.searchParams.get("format") === "csv")
    return new NextResponse(toSheet(products), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${slug(v.name)}-products.csv"`, "cache-control": "no-store" },
    });
  return NextResponse.json({ vendor: v.name, products, canEdit: access(ctx, vendorId) === "office" });
}

export async function POST(req: NextRequest) {
  const ctx = await getCtx(serverSql);
  if (!ctx) return err("Please sign in", 401);
  const body = (await req.json().catch(() => ({}))) as { vendorId?: string; action?: string; id?: string; fields?: unknown; csv?: string; removeMissing?: boolean };
  const vendorId = body.vendorId ?? "";
  const can = access(ctx, vendorId);
  if (!can) return err("Not your vendor", 403);
  const v = await vendorOf(vendorId);
  if (!v) return err("Unknown vendor", 404);
  const who = { userId: ctx.userId, name: ctx.name };
  const sql = serverSql();
  try {
    switch (body.action) {
      case "change": {
        const f = cleanFields(body.fields);
        if (can === "stock" && Object.keys(f).some((k) => k !== "availability")) return err("Packing staff can change stock only. Ask your office for prices.", 403);
        const bad = checkFields(f);
        if (bad) return err(bad);
        return NextResponse.json(await changeOne(sql, vendorId, String(body.id), f, who));
      }
      case "add": {
        if (can !== "office") return err("Only your office can add products", 403);
        const f = cleanFields(body.fields);
        const full: ProductFields = { name: f.name ?? "", category: f.category ?? "dry", pack: f.pack || "Each", unit: f.unit || "each", price: f.price ?? 0, availability: f.availability ?? "in" };
        const bad = checkFields(full);
        if (bad) return err(bad);
        const p: Product = newProduct(v, slug(`${full.name} ${full.pack}`), full);
        return NextResponse.json(await applyVendorPlan(sql, vendorId, { add: [p], change: [] }, who));
      }
      case "remove":
        if (can !== "office") return err("Only your office can remove products", 403);
        return NextResponse.json(await removeOne(sql, vendorId, String(body.id), who));
      case "sheet":
      case "applySheet": {
        if (can !== "office") return err("Only your office can upload the products sheet", 403);
        if (!body.csv || body.csv.length > 5_000_000) return err("Attach your products sheet (Excel or CSV, up to 5 MB)");
        const plan = planSheet(body.csv, await vendorProducts(sql, vendorId), v);
        if (body.action === "sheet")
          return NextResponse.json({
            add: plan.add.length, change: plan.change.length, unchanged: plan.unchanged, missing: plan.missing.length,
            addSample: plan.add.slice(0, 8).map((p) => `${p.name}, ${p.pack} — $${p.price.toFixed(2)}`),
            priceSample: plan.change.filter((c) => c.before.price !== c.after.price).slice(0, 8).map((c) => ({ name: c.after.name, before: c.before.price, after: c.after.price, bigRise: c.bigRise })),
            bigRises: plan.change.filter((c) => c.bigRise).length,
            // Everything else that changes (stock, pack, name, unit, type), so nothing flips unseen.
            otherSample: plan.change
              .map((c) => {
                const what: string[] = [];
                const stock = { in: "In stock", low: "Running low", out: "Out" } as const;
                if (c.before.availability !== c.after.availability) what.push(`${stock[c.before.availability]} → ${stock[c.after.availability]}`);
                if (c.before.pack !== c.after.pack) what.push(`pack ${c.before.pack || "—"} → ${c.after.pack}`);
                if (c.before.name !== c.after.name) what.push(`name was “${c.before.name}”`);
                if (c.before.unit !== c.after.unit) what.push(`sold by ${c.before.unit} → ${c.after.unit}`);
                if (c.before.category !== c.after.category) what.push("type changed");
                return what.length ? `${c.after.name}: ${what.join(", ")}` : null;
              })
              .filter(Boolean)
              .slice(0, 10),
            otherCount: plan.change.filter((c) => c.before.availability !== c.after.availability || c.before.pack !== c.after.pack || c.before.name !== c.after.name || c.before.unit !== c.after.unit || c.before.category !== c.after.category).length,
            missingSample: plan.missing.slice(0, 8).map((p) => p.name),
            problems: plan.problems.slice(0, 30), problemCount: plan.problems.length,
            shopify: !!plan.shopify, notActive: plan.notActive ?? 0,
          });
        const r = await applyVendorPlan(sql, vendorId, { ...plan, remove: body.removeMissing ? plan.missing : [] }, who);
        return NextResponse.json(r);
      }
      default:
        return err("Unknown action");
    }
  } catch (e) {
    return err(e instanceof Error ? e.message : "Couldn't save. Try again in a minute.");
  }
}
