"use client";
// Products → Keep prices up to date (founder 20/12): connect the vendor's own system (Shopify or a spreadsheet link),
// or upload a list when prices change. Kept off the product list so the list stays simple.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Card, Screen, Title } from "@/components/ui";
import { ProductSync } from "@/components/vendor/ProductSync";
import { UploadList } from "@/components/vendor/UploadList";
import { dataSource } from "@/lib/supabase";
import { useSession } from "@/state/stores";

export default function KeepPricesUpToDate() {
  const vendorId = useSession((s) => s.session?.vendorId) ?? "";
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>Keep prices up to date</Title>
        <Card className="text-mist">On the live app, vendors connect Shopify or upload a price list here.</Card>
      </Screen>
    );
  return (
    <Screen>
      <Link href="/vendor/products" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> Products
      </Link>
      <Title sub="Connect your system once, or upload a list when your prices change.">Keep prices up to date</Title>
      {note && <Card className="mb-3 bg-sea">{note}</Card>}
      <ProductSync vendorId={vendorId} onChanged={() => router.refresh()} />
      <UploadList vendorId={vendorId} onDone={(msg) => setNote(msg)} />
    </Screen>
  );
}
