"use client";
// Products → + → Connect Shopify / Connect a spreadsheet: read every morning (founder 20/12).
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AddScreen } from "@/components/vendor/AddScreen";
import { ProductSync } from "@/components/vendor/ProductSync";
import { useSession } from "@/state/stores";

function Connect() {
  const vendorId = useSession((s) => s.session?.vendorId) ?? "";
  const kind = useSearchParams().get("kind") === "sheet" ? "sheet" : "shopify";
  return (
    <AddScreen
      back="/vendor/products/add"
      backLabel="Add products"
      title={kind === "shopify" ? "Connect Shopify" : "Connect a spreadsheet"}
      sub={kind === "shopify" ? "Your prices and stock update here every morning. Nothing changes in your Shopify." : "We read your list every morning: Google Sheets, or a link to an Excel or CSV file."}
    >
      <ProductSync vendorId={vendorId} kind={kind} onChanged={() => {}} />
    </AddScreen>
  );
}

export default function ConnectPage() {
  return (
    <Suspense>
      <Connect />
    </Suspense>
  );
}
