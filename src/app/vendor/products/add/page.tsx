"use client";
// Products → +: every way to add products, one per row (founder 20/12). Each opens its own short screen.
import Link from "next/link";
import { useEffect, useState } from "react";
import { contactLinks } from "@/components/ContactUs";
import { Icon, type IconName } from "@/components/Icon";
import { Chevron, cx } from "@/components/ui";
import { AddScreen } from "@/components/vendor/AddScreen";
import { formatTimestamp } from "@/domain/dates";
import type { SyncState } from "@/server/productSync";
import { useSession } from "@/state/stores";

function Row({ href, icon, title, sub, on, external }: { href: string; icon: IconName; title: string; sub: string; on?: boolean; external?: boolean }) {
  const inner = (
    <>
      <span className={cx("grid size-11 shrink-0 place-items-center rounded-full", on ? "bg-palm text-white" : "bg-sea text-palm")}>
        <Icon name={on ? "check" : icon} size={21} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-[13.5px] text-mist">{sub}</span>
      </span>
      <Chevron />
    </>
  );
  const cls = "flex min-h-[72px] items-center gap-3 px-4 py-3";
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {inner}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  );
}

export default function AddProducts() {
  const vendorId = useSession((s) => s.session?.vendorId) ?? "";
  const vendorName = useSession((s) => s.session?.userName) ?? "";
  const [sync, setSync] = useState<SyncState | null>(null);
  useEffect(() => {
    if (!vendorId) return;
    fetch(`/api/vendor/sync?vendorId=${encodeURIComponent(vendorId)}`)
      .then((r) => (r.ok ? r.json() : { sync: null }))
      .then((b) => setSync(b.sync ?? null))
      .catch(() => setSync(null));
  }, [vendorId]);
  const on = (k: "shopify" | "sheet") => !!sync?.enabled && sync.kind === k;
  const status = sync?.lastRunAt ? `Connected · updated ${formatTimestamp(sync.lastRunAt).replace(/ (am|pm)$/, "\u00a0$1")}` : "Connected · updates every morning";
  const ask = contactLinks(`${vendorName ? `${vendorName} here. ` : ""}Please load our price list (attached)`);
  return (
    <AddScreen back="/vendor/products" backLabel="Products" title="Add products" sub="Pick the easiest way for you. You can change it any time.">
      <div className="divide-y divide-line overflow-hidden rounded-card bg-white">
        <Row href="/vendor/products/add/one" icon="plus" title="One product" sub="Type in the name, pack and price" />
        <Row href="/vendor/products/add/connect?kind=shopify" icon="shop" title="Connect Shopify" sub={on("shopify") ? status : "Prices and stock update every morning"} on={on("shopify")} />
        <Row href="/vendor/products/add/connect?kind=sheet" icon="list" title="Connect a spreadsheet" sub={on("sheet") ? status : "Google Sheets or a file link, read every morning"} on={on("sheet")} />
        <Row href="/vendor/products/add/upload" icon="box" title="Upload a file" sub="Your Shopify export, Excel or CSV" />
      </div>
      <p className="mt-5 mb-2 text-[14px] font-semibold text-mist">Easier for you?</p>
      <div className="divide-y divide-line overflow-hidden rounded-card bg-white">
        <Row href={ask.whatsapp ?? ask.email} external icon="chat" title="Send us your price list" sub="A photo, PDF or any file. We load it for you." />
        <Row href={contactLinks(`${vendorName ? `${vendorName} here. ` : ""}We keep our prices in`).whatsapp ?? ask.email} external icon="help" title="Another system" sub="Square, QuickBooks, NetSuite… tell us which and we connect it" />
      </div>
    </AddScreen>
  );
}
