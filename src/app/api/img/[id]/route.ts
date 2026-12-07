// A product's small photo (product_images). Public: product photos aren't private. Cached for a year by the
// phone and the CDN; the address carries ?v=<when it was saved>, so a new photo gets a new address.
import { NextResponse } from "next/server";
import { serverSql } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [img] = await serverSql().query<{ mime: string; bytes: Uint8Array }>("select mime, bytes from product_images where product_id = $1", [id]);
  if (!img) return new NextResponse(null, { status: 404, headers: { "cache-control": "public, max-age=3600" } });
  return new NextResponse(Buffer.from(img.bytes), {
    headers: { "content-type": img.mime, "cache-control": "public, max-age=31536000, immutable" },
  });
}
