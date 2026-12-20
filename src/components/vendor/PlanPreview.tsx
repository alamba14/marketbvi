"use client";
// What an upload or a sync would change, before anything is saved (shared by the products sheet and the sync).
// Says plainly that nothing is saved yet, and keeps long problem lists folded so the save button stays in reach
// (founder 20/12: Mangia's upload stopped at the preview and was never saved).
import { cx } from "@/components/ui";
import { usd } from "@/domain/money";
import type { PlanSummary } from "@/domain/vendorSheet";

export function PlanPreview({
  preview,
  removeMissing,
  onRemoveMissing,
  source = "sheet",
}: {
  preview: PlanSummary;
  removeMissing: boolean;
  onRemoveMissing: (v: boolean) => void;
  source?: "sheet" | "shop";
}) {
  const nothing = !preview.add && !preview.change && !(removeMissing && preview.missing);
  return (
    <div className="mt-3 space-y-2 text-[14.5px]">
      {!nothing && (
        <p className="rounded-xl bg-mango-soft px-3 py-2.5 font-semibold">
          Not saved yet. Check the changes, then tap the button at the bottom.
        </p>
      )}
      {preview.shopify && source === "sheet" && (
        <p className="text-mist">
          Read as your Shopify export{preview.notActive ? ` (${preview.notActive} draft or archived product${preview.notActive === 1 ? "" : "s"} left out)` : ""}.
        </p>
      )}
      <p className="font-semibold">
        {preview.add} new · {preview.change} changed · {preview.unchanged} the same
      </p>
      {preview.addSample.length > 0 && (
        <p className="text-mist">
          New: {preview.addSample.join("; ")}
          {preview.add > preview.addSample.length ? " …" : ""}
        </p>
      )}
      {preview.priceSample.length > 0 && (
        <ul className="text-mist">
          {preview.priceSample.map((x) => (
            <li key={x.name} className={cx((x.bigRise || x.bigDrop) && "font-semibold text-coral")}>
              {x.name}: {usd(x.before)} → {usd(x.after)}
              {x.bigRise ? " (up more than 20%, please check)" : x.bigDrop ? " (down more than 20%, please check)" : ""}
            </li>
          ))}
        </ul>
      )}
      {preview.otherSample.length > 0 && (
        <div className="text-mist">
          <p className="font-semibold text-ink">Other changes ({preview.otherCount}):</p>
          <ul>
            {preview.otherSample.map((t) => (
              <li key={t}>{t}</li>
            ))}
            {preview.otherCount > preview.otherSample.length && <li>…</li>}
          </ul>
        </div>
      )}
      {preview.problemCount > 0 && (
        <details className="rounded-xl bg-sand p-2.5">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">
            {preview.problemCount} item{preview.problemCount === 1 ? "" : "s"} left as they were (tap to see why)
          </summary>
          <ul className="mt-1">
            {preview.problems.map((p) => (
              <li key={`${p.row}-${p.text}`}>
                {source === "sheet" ? `Row ${p.row}: ` : ""}
                {p.text}
              </li>
            ))}
            {preview.problemCount > preview.problems.length && <li>…</li>}
          </ul>
        </details>
      )}
      {preview.missing > 0 && (
        <label className="flex min-h-11 items-start gap-2.5 rounded-xl bg-sea p-2.5">
          <input type="checkbox" checked={removeMissing} onChange={(e) => onRemoveMissing(e.target.checked)} className="mt-1 h-5 w-5 accent-[var(--color-palm)]" />
          <span>
            Also remove the <b>{preview.missing}</b> product{preview.missing === 1 ? "" : "s"} not {source === "shop" ? "in your system" : "on your sheet"} ({preview.missingSample.join(", ")}
            {preview.missing > preview.missingSample.length ? " …" : ""}).
            <span className="block text-[13px] text-mist">Leave this off if {source === "shop" ? "you also sell things here that aren't there" : "your sheet is only part of your list"}.</span>
          </span>
        </label>
      )}
    </div>
  );
}
