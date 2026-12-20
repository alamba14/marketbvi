"use client";
// Products → + → One product.
import { useRouter } from "next/navigation";
import { AddProduct } from "@/components/vendor/AddProduct";
import { AddScreen } from "@/components/vendor/AddScreen";
import { useSession } from "@/state/stores";

export default function AddOne() {
  const vendorId = useSession((s) => s.session?.vendorId) ?? "";
  const router = useRouter();
  return (
    <AddScreen back="/vendor/products/add" backLabel="Add products" title="One product" sub="Kitchens can order it as soon as you add it.">
      <AddProduct vendorId={vendorId} onAdded={(name) => router.push(`/vendor/products?done=${encodeURIComponent(`${name} added. Kitchens can order it now.`)}`)} />
    </AddScreen>
  );
}
