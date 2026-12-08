// Photos by name (founder, 8/12): searches Open Food Facts by name for products with no photo, keeps the best
// match as a suggestion (photo_suggestions), and — only after an admin says "right photo" — saves the small photo.
// Open Food Facts allows about 10 searches a minute, so the 5-minute job asks a handful each run.
import { bestMatch, offSearchServiceUrl, offSearchUrl, searchTerms, toHits, worthSearching, type OffHit } from "@/domain/photoMatch";
import type { Sql } from "@/data/supabase/pgStore";
import { getImage, getJson } from "./photos";

const PER_RUN = 6;
const GAP_MS = 6_500; // ≤ 10 searches a minute

/** Products to search next: no photo yet, never searched; drinks first. */
async function nextToSearch(sql: Sql, limit: number) {
  const rows = await sql.query<{ id: string; name: string; pack: string; vendor_id: string; category: string }>(
    `select p.id, p.name, p.pack, p.vendor_id, p.category from products p
      where (p.photo = 'none' or (p.photo is null and coalesce(p.barcode, '') = ''))
        and p.removed_at is null and p.vendor_id <> 'k-marks' and p.category in ('beverage', 'wine_spirits', 'dry', 'dairy', 'frozen', 'bakery')
        and p.name !~ '(19|20)[0-9]{2}'
        and not exists (select 1 from photo_suggestions s where s.product_id = p.id)
      order by case p.category when 'beverage' then 0 when 'wine_spirits' then 1 else 2 end, p.vendor_id, p.name
      limit $1`,
    [limit * 4],
  );
  const worth = rows.filter((r) => worthSearching({ name: r.name, vendorId: r.vendor_id, category: r.category }));
  // Not worth a search (too few words to match safely): settle them so they aren't picked again.
  const skip = rows.filter((r) => !worth.includes(r)).map((r) => r.id);
  if (skip.length)
    await sql.query("insert into photo_suggestions (product_id, status) select unnest($1::text[]), 'nomatch' on conflict (product_id) do nothing", [skip]);
  return worth;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Search a few products by name within `budgetMs`. Unanswered searches (no signal, busy) are tried next run. */
export async function suggestPhotos(sql: Sql, budgetMs = 40_000, gapMs = GAP_MS) {
  const start = Date.now();
  const todo = await nextToSearch(sql, PER_RUN);
  let searched = 0;
  let suggested = 0;
  let failed = 0;
  let lastError = "";
  const seen: string[] = [];
  for (const p of todo.slice(0, PER_RUN)) {
    if (searched + failed > 0) await wait(gapMs);
    const left = budgetMs - (Date.now() - start);
    if (left < 6_000) break;
    let hits: OffHit[];
    const terms = searchTerms(p.name);
    const ms = Math.min(12_000, left - 1_000);
    try {
      hits = toHits(await getJson(offSearchServiceUrl(terms), ms));
      if (!hits.length) hits = toHits(await getJson(offSearchUrl(terms), ms)); // nothing at all: try the older search once
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      try {
        hits = toHits(await getJson(offSearchUrl(terms), ms));
      } catch (e2) {
        lastError += ` / ${e2 instanceof Error ? e2.message : String(e2)}`;
        failed++; // slow or busy: this product is tried again next run
        if (failed >= 2) break;
        continue;
      }
    }
    searched++;
    seen.push(`${p.name}: ${hits.length}`);
    const best = bestMatch({ name: p.name, pack: p.pack }, hits);
    if (best && !best.hit.image_front_small_url) {
      // the search gives no photo address: ask the product page for it (by code, like the barcode lookups)
      const prod = (await getJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(best.hit.code)}?fields=image_front_small_url`).catch(() => null)) as
        | { product?: { image_front_small_url?: string } }
        | null;
      const url = prod?.product?.image_front_small_url;
      best.hit.image_front_small_url = url && /^https:\/\/images\.openfoodfacts\.org\//.test(url) ? url : undefined;
    }
    if (best?.hit.image_front_small_url) {
      suggested++;
      await sql.query(
        `insert into photo_suggestions (product_id, status, code, off_name, off_brand, off_quantity, image_url, score)
         values ($1, 'open', $2, $3, $4, $5, $6, $7) on conflict (product_id) do nothing`,
        [p.id, best.hit.code, best.hit.product_name ?? null, best.hit.brands ?? null, best.hit.quantity ?? null, best.hit.image_front_small_url, best.score],
      );
    } else {
      await sql.query("insert into photo_suggestions (product_id, status) values ($1, 'nomatch') on conflict (product_id) do nothing", [p.id]);
    }
  }
  console.info(`photos by name: searched ${searched}, suggested ${suggested}, failed ${failed}, ${Date.now() - start} ms${lastError ? ` (${lastError})` : ""} — hits: ${seen.join("; ")}`);
  return { searched, suggested, failed };
}

export interface Suggestion {
  productId: string;
  name: string;
  pack: string;
  vendor: string;
  offName: string;
  offBrand: string;
  offQuantity: string;
  imageUrl: string;
  score: number;
}

/** Open suggestions, surest first, and how far the search has got. */
export async function listSuggestions(sql: Sql, limit = 20) {
  const open = await sql.query<Record<string, unknown>>(
    `select s.product_id, p.name, p.pack, v.name as vendor, s.off_name, s.off_brand, s.off_quantity, s.image_url, s.score
       from photo_suggestions s join products p on p.id = s.product_id join vendors v on v.id = p.vendor_id
      where s.status = 'open' order by s.score desc, p.name limit $1`,
    [limit],
  );
  const counts = await sql.query<{ status: string; n: number }>("select status, count(*)::int as n from photo_suggestions group by status");
  const n = (k: string) => counts.find((c) => c.status === k)?.n ?? 0;
  return {
    open: open.map(
      (r): Suggestion => ({
        productId: String(r.product_id), name: String(r.name), pack: String(r.pack ?? ""), vendor: String(r.vendor),
        offName: String(r.off_name ?? ""), offBrand: String(r.off_brand ?? ""), offQuantity: String(r.off_quantity ?? ""),
        imageUrl: String(r.image_url), score: Number(r.score),
      }),
    ),
    counts: { open: n("open"), yes: n("yes"), no: n("no"), searched: n("open") + n("yes") + n("no") + n("nomatch") },
  };
}

/** "Right photo": save the small photo and show it in the app. "Wrong": never show it. */
export async function answerSuggestion(sql: Sql, productId: string, right: boolean, by: string): Promise<{ ok: true } | { error: string }> {
  const [s] = await sql.query<{ status: string; code: string; image_url: string }>(
    "select status, code, image_url from photo_suggestions where product_id = $1",
    [productId],
  );
  if (!s || s.status !== "open") return { error: "This suggestion was already answered" };
  if (right) {
    if (!/^https:\/\/images\.openfoodfacts\.org\//.test(s.image_url)) return { error: "Not an Open Food Facts photo" };
    const img = await getImage(s.image_url).catch(() => null);
    if (!img) return { error: "Couldn't get the photo just now. Try again in a minute." };
    await sql.query(
      `insert into product_images (product_id, mime, bytes, source) values ($1, $2, $3, $4)
       on conflict (product_id) do update set mime = excluded.mime, bytes = excluded.bytes, source = excluded.source, fetched_at = now()`,
      [productId, img.mime, img.bytes, `openfoodfacts:${s.code}:by-name`],
    );
    await sql.query("update products set photo = 'found' where id = $1", [productId]);
  }
  await sql.query("update photo_suggestions set status = $2, answered_at = now(), answered_by = $3 where product_id = $1", [productId, right ? "yes" : "no", by]);
  return { ok: true };
}
