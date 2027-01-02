// One request = one MarketRepo call: check permission → set the actor from the signed-in user →
// run the business rules (core/service) → redact what this user may not see.
import type { MarketService } from "@/data/core/service";
import type { Vendor, VendorOrder } from "@/domain/types";
import { isPhotoName } from "@/lib/photos";
import { todayISO } from "@/domain/dates";
import { VENDOR_OFFICE } from "@/domain/roles";
import { actorArg, actorFor, allowed, hasTwoStep, isDriver, isTeam, twoStep, type Ctx, type Method } from "./permissions";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * Drivers never see prices or money, and only what their run needs: Speedy's deliveries from yesterday on,
 * without notes, who confirmed, or check-in details.
 */
function redactForDriver(vos: VendorOrder[]): VendorOrder[] {
  const since = todayISO(new Date(Date.now() - 86_400_000));
  return vos
    .filter((v) => (v.shipment.route === "speedys_gun_creek" || v.shipment.route === "speedys_spanish_town") && v.shipment.deliveryDate >= since)
    .map((v) => ({
      ...v,
      shipment: { ...v.shipment, goods: 0 },
      lines: v.lines.map((l) => ({ ...l, price: 0, change: l.change?.kind === "swap" ? { ...l.change, price: 0 } : l.change?.kind === "price" ? { ...l.change, newPrice: 0 } : l.change })),
      credits: [],
      vendorNote: "",
      note: "",
      confirmedBy: null,
      // A first sign-off waiting for approval carries swap and price changes: never to the driver.
      confirmDraft: null,
      checkIn: v.checkIn ? { ...v.checkIn, lines: [], signedBy: "", by: "", tempF: undefined } : v.checkIn,
    }));
}

/** Packing staff (vendor_staff without the office role) can't change prices or set a swap price (founder, 4/12). */
async function packersKeepPrices(svc: MarketService, ctx: Ctx, args: unknown[]) {
  const vendorId = args[0];
  if (ctx.memberships.some((m) => m.vendorId === vendorId && VENDOR_OFFICE.includes(m.role))) return;
  const input = (args[2] ?? {}) as { lines?: Record<string, { change?: { kind?: string; productId?: string; price?: number; newPrice?: number } | null }> };
  const products = await svc.listProducts("");
  // What the office already confirmed stays allowed (a packer fixing the box count re-sends it unchanged).
  const saved = await svc.getVendorOrder(String(vendorId), String(args[1])).catch(() => null);
  for (const [lineId, c] of Object.entries(input.lines ?? {})) {
    const before = saved?.lines.find((l) => l.id === lineId)?.change as { kind?: string; productId?: string; price?: number; newPrice?: number } | null | undefined;
    if (c?.change?.kind === "price" && !(before?.kind === "price" && before.newPrice === c.change.newPrice)) throw new HttpError(403, "Only the vendor's office can change prices");
    if (c?.change?.kind === "swap") {
      const p = products.find((x) => x.id === c.change!.productId);
      const same = before?.kind === "swap" && before.productId === c.change.productId && before.price === c.change.price;
      if (!same && (!p || p.price !== c.change.price)) throw new HttpError(403, "Swaps from packing staff use the catalog price");
    }
  }
}

/** The rehearsal's test kitchens and vendors, and whether this person holds a role at one of them. */
async function testWorld(svc: MarketService, ctx: Ctx) {
  const [props, vendors] = await Promise.all([svc.listProperties(), svc.listVendors()]);
  const testIds = new Set([...props.filter((p) => p.test).map((p) => p.id), ...vendors.filter((v) => v.test).map((v) => v.id)]);
  const rehearsing = ctx.memberships.some((m) => testIds.has(m.propertyId ?? "") || testIds.has(m.vendorId ?? ""));
  return { testIds, rehearsing };
}

export const TWO_STEP_NEEDED = "Type your two-step code first.";

/** On the real database a photo is always a stored name (see src/lib/photos.ts), never an image in the row. */
export function badPhoto(value: unknown, depth = 0): boolean {
  if (depth > 6 || value === null || typeof value !== "object") return false;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === "photo" && v !== undefined && v !== null && !(typeof v === "string" && isPhotoName(v))) return true;
    if (typeof v === "object" && badPhoto(v, depth + 1)) return true;
  }
  return false;
}

export async function handle(svc: MarketService, ctx: Ctx, method: string, rawArgs: unknown[]): Promise<unknown> {
  if (method === "resetDemo" || method === "subscribe") throw new HttpError(400, "Not available");
  const args = [...rawArgs];
  if (badPhoto(args)) throw new HttpError(400, "Photo not saved. Take it again.");

  // Who is acting is decided here, never by the browser.
  if (method === "placeOrder") args[1] = ctx.name;
  const ai = actorArg[method as keyof typeof actorArg];
  if (ai !== undefined) args[ai] = actorFor(ctx, args[ai] as { onBehalfOf?: string } | undefined);
  // A vendor user always records drops as itself.
  if (method === "recordCheckpoints" && !isTeam(ctx) && !isDriver(ctx)) {
    const own = ctx.memberships.find((m) => m.vendorId)?.vendorId;
    args[2] = { vendorId: (args[2] as { vendorId?: string } | undefined)?.vendorId ?? own };
  }

  // Buyers may retry their own failed card charge.
  if (method === "retryCharge" && !isTeam(ctx)) {
    const props = ctx.memberships.filter((m) => m.propertyId && ["accounts", "purchasing", "owner"].includes(m.role)).map((m) => m.propertyId!);
    const mine = (await Promise.all(props.map((p) => svc.listCardCharges(p)))).flat();
    if (!mine.some((c) => c.id === args[0])) throw new HttpError(403, "Not allowed");
    return svc.retryCharge(args[0] as string, args[1] as { who: string });
  }

  if (!allowed(ctx, method, args)) throw new HttpError(403, "Not allowed");
  if (twoStep.has(method as Method) && !hasTwoStep(ctx)) throw new HttpError(403, TWO_STEP_NEEDED);
  if (method === "confirmVendorOrder" && !isTeam(ctx)) await packersKeepPrices(svc, ctx, args);
  const fn = (svc as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method];
  if (typeof fn !== "function") throw new HttpError(404, "Unknown action");
  let result = await fn.apply(svc, args); // bound: a method may call another one of the service

  if (!isTeam(ctx) && (method === "listProperties" || method === "listVendors" || method === "listProducts")) {
    const { testIds, rehearsing } = await testWorld(svc, ctx);
    if (!rehearsing) {
      if (method === "listProducts") result = (result as { vendorId: string }[]).filter((p) => !testIds.has(p.vendorId));
      else result = (result as { id: string }[]).filter((x) => !testIds.has(x.id));
    }
  }
  // A vendor's people see other vendors' names, days and drop points, never their bank, order emails or
  // customer numbers (rule 6: each customer sees only its own data). Kitchens and the team are unchanged.
  if (method === "listVendors" && !isTeam(ctx) && !ctx.memberships.some((m) => m.propertyId)) {
    const own = new Set(ctx.memberships.map((m) => m.vendorId).filter(Boolean));
    result = (result as Vendor[]).map((v) => (own.has(v.id) ? v : { ...v, bankName: "", accountMasked: "", orderEmail: undefined, orderCc: undefined, customerNumbers: undefined }));
  }
  // Drivers never receive prices, not even in the catalogue (they only need names and categories).
  if (isDriver(ctx) && !isTeam(ctx) && method === "listProducts") return (result as { price: number }[]).map((p) => ({ ...p, price: 0 }));
  if (isDriver(ctx) && !isTeam(ctx) && method === "listAllVendorOrders") {
    // A real driver's run never shows the rehearsal kitchen's boxes (only someone who also holds a test role sees them).
    const { testIds, rehearsing } = await testWorld(svc, ctx);
    const vos = (result as VendorOrder[]).filter((v) => rehearsing || (!testIds.has(v.propertyId) && !testIds.has(v.vendorId)));
    return redactForDriver(vos);
  }
  if (isDriver(ctx) && !isTeam(ctx) && method === "listAllOrders") return [];
  // A first sign-off waiting for the vendor's second person is the vendor's own business: kitchens see the
  // order as not yet confirmed, without the proposed changes (Sea World two sign-offs, 20/12).
  if (!isTeam(ctx) && !ctx.memberships.some((m) => m.vendorId)) return withoutDrafts(result);
  return result;
}

/** A copy without confirmDraft anywhere (the result may be the store's cached snapshot: never mutate it). */
function withoutDrafts(x: unknown): unknown {
  if (Array.isArray(x)) return x.some(hasDraft) ? x.map(withoutDrafts) : x;
  if (x && typeof x === "object" && hasDraft(x)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x)) if (k !== "confirmDraft") out[k] = withoutDrafts(v);
    return out;
  }
  return x;
}
function hasDraft(x: unknown): boolean {
  if (Array.isArray(x)) return x.some(hasDraft);
  if (!x || typeof x !== "object") return false;
  return Object.entries(x).some(([k, v]) => (k === "confirmDraft" && v != null) || ((k === "vendorOrders" || k === "vendorOrder") && hasDraft(v)));
}
