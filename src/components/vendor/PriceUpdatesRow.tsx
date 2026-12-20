"use client";
// The one line on Products that says how prices are kept up to date, and opens Products → Keep prices up to date.
// Founder 20/12: the list stays the main thing; this says at a glance whether anything needs the vendor.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Chevron, cx } from "@/components/ui";
import { formatTimestamp } from "@/domain/dates";
import type { SyncState } from "@/server/productSync";

export function PriceUpdatesRow({ vendorId }: { vendorId: string }) {
  const [sync, setSync] = useState<SyncState | null | undefined>(undefined);
  useEffect(() => {
    fetch(`/api/vendor/sync?vendorId=${encodeURIComponent(vendorId)}`)
      .then((r) => (r.ok ? r.json() : { sync: null }))
      .then((b) => setSync(b.sync ?? null))
      .catch(() => setSync(null));
  }, [vendorId]);
  // Founder 20/12: Products stays the list. This shows only when the vendor has something to do.
  if (!sync?.enabled) return null;

  const on = !!sync?.enabled;
  const toCheck = (sync?.held?.change.length ?? 0) + (sync?.held?.missing.length ? 1 : 0);
  const failed = on && sync?.lastStatus === "error";
  const where = sync?.kind === "sheet" ? "your spreadsheet" : "Shopify";
  if (!failed && !toCheck) return null;
  const [title, sub, tone] = !on
    ? ["Keep prices up to date", "Connect Shopify or upload a list", "plain"]
    : failed
      ? [`Connected to ${where}`, "Couldn't update this morning", "coral"]
      : toCheck
        ? [`${sync!.held!.change.length || sync!.held!.missing.length} ${sync!.held!.change.length ? "price" : "product"}${(sync!.held!.change.length || sync!.held!.missing.length) === 1 ? "" : "s"} to check`, `Connected to ${where}`, "mango"]
        : [`Connected to ${where}`, sync!.lastRunAt ? `Updated ${formatTimestamp(sync!.lastRunAt).replace(/ (am|pm)$/, "\u00a0$1")}` : "Updates every morning", "palm"];

  return (
    <Link href={`/vendor/products/add/connect?kind=${sync!.kind}`} className={cx("mb-3 flex min-h-[68px] items-center gap-3 rounded-card px-4 py-3", tone === "mango" ? "bg-mango-soft" : "bg-white")}>
      <span
        className={cx(
          "grid size-10 shrink-0 place-items-center rounded-full",
          tone === "coral" ? "bg-coral-soft text-coral" : tone === "mango" ? "bg-white text-ink" : tone === "palm" ? "bg-sea text-palm" : "bg-sea text-palm",
        )}
      >
        <Icon name={tone === "coral" || tone === "mango" ? "alert" : tone === "palm" ? "check" : "list"} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className={cx("block text-[13.5px]", tone === "coral" ? "text-coral" : "text-mist")}>{sub}</span>
      </span>
      <Chevron />
    </Link>
  );
}
