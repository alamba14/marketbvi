"use client";
// Products → + → Upload a file: Shopify's export as it is, or the vendor's list from here. Excel or CSV.
import { useRouter } from "next/navigation";
import { AddScreen } from "@/components/vendor/AddScreen";
import { UploadList } from "@/components/vendor/UploadList";
import { useSession } from "@/state/stores";

export default function Upload() {
  const vendorId = useSession((s) => s.session?.vendorId) ?? "";
  const router = useRouter();
  return (
    <AddScreen back="/vendor/products/add" backLabel="Add products" title="Upload a file" sub="You see every change before anything is saved.">
      <UploadList vendorId={vendorId} onDone={(msg) => router.push(`/vendor/products?done=${encodeURIComponent(msg)}`)} />
    </AddScreen>
  );
}
