// Finds product photos by exact barcode in Open Food Facts and keeps a small copy (product_images).
// Runs a little at a time from the 5-minute job, so it stays well inside Open Food Facts' limits and never
// slows the app; new imports are picked up the same way.
import { barcodeCandidates, isStoreCode, offPhotoUrl, offProductUrl } from "@/domain/photos";
import { contactSettings } from "@/domain/settings";
import type { Sql } from "@/data/supabase/pgStore";

const UA = `MarketBVI/1.0 (${contactSettings.email})`; // Open Food Facts asks apps to name themselves
const MAX_BYTES = 200_000;

export async function getJson(url: string, ms = 8000): Promise<unknown> {
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(ms) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts ${res.status}`);
  return res.json();
}

export async function getImage(url: string): Promise<{ mime: string; bytes: Buffer } | null> {
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  return bytes.length > 0 && bytes.length <= MAX_BYTES ? { mime, bytes } : null;
}

/** One product: 'found' (photo saved), 'none' (no exact match), or null (couldn't ask now: try next time). */
async function findOne(sql: Sql, p: { id: string; barcode: string }): Promise<"found" | "none" | null> {
  if (isStoreCode(p.barcode)) return "none";
  try {
    for (const code of barcodeCandidates(p.barcode)) {
      const url = offPhotoUrl(code, await getJson(offProductUrl(code)));
      if (!url) continue;
      const img = await getImage(url);
      if (!img) continue;
      await sql.query(
        `insert into product_images (product_id, mime, bytes, source) values ($1, $2, $3, $4)
         on conflict (product_id) do update set mime = excluded.mime, bytes = excluded.bytes, source = excluded.source, fetched_at = now()`,
        [p.id, img.mime, img.bytes, `openfoodfacts:${code}`],
      );
      return "found";
    }
    return "none";
  } catch {
    return null;
  }
}

/** Look for up to `limit` products' photos, a few at a time, within `budgetMs`. */
export async function findPhotos(sql: Sql, limit = 60, budgetMs = 45_000) {
  const start = Date.now();
  const todo = await sql.query<{ id: string; barcode: string }>(
    "select id, barcode from products where barcode is not null and photo is null order by vendor_id, id limit $1",
    [limit],
  );
  let found = 0;
  let none = 0;
  for (let i = 0; i < todo.length && Date.now() - start < budgetMs; i += 8) {
    const results = await Promise.all(todo.slice(i, i + 8).map((p) => findOne(sql, p).then((r) => [p.id, r] as const)));
    for (const [id, r] of results) {
      if (!r) continue;
      await sql.query("update products set photo = $2 where id = $1", [id, r]);
      if (r === "found") found++;
      else none++;
    }
  }
  const [left] = await sql.query<{ n: number }>("select count(*)::int as n from products where barcode is not null and photo is null");
  return { found, none, left: left?.n ?? 0 };
}
