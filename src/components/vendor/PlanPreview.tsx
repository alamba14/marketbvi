"use client";
// What an upload or a sync would change, before anything is saved (shared by the products sheet and the sync).
// Founder 20/12: simple and calm. Two numbers, then only what needs the vendor's eye (big price moves); everything
// else folds away. "Not saved yet" stays visible (Mangia's upload stopped at the preview and was never saved).
import { cx } from "@/components/ui";
import { usd } from "@/domain/money";
import type { PlanSummary } from "@/domain/vendorSheet";

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="rounded-2xl bg-sea px-4 py-3">
      <p className="font-display text-[30px] leading-none font-bold tabular">{n}</p>
      <p className="mt-1 text-[13.5px] text-mist">{label}</p>
    </div>
  );
}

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
  const where = source === "shop" ? "in your system" : "on your sheet";
  const nothing = !preview.add && !preview.change && !(removeMissing && preview.missing);
  if (nothing) return <p className="mt-4 rounded-2xl bg-sea px-4 py-3 text-[15px]">Everything already matches. Nothing to update.</p>;
  const details = preview.addSample.length + preview.otherSample.length + preview.problemCount + preview.missing > 0;
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between">
        <p className="font-semibold">What will change</p>
        <span className="rounded-full bg-mango-soft px-2.5 py-1 text-[12.5px] font-semibold">Not saved yet</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Stat n={preview.add} label={preview.add === 1 ? "new product" : "new products"} />
        <Stat n={preview.change} label="updated" />
      </div>

      {preview.checkCount > 0 && (
        <div className="mt-3 rounded-2xl border border-line p-3.5">
          <p className="font-semibold">
            {preview.checkCount === 1 ? "1 price moved a lot" : `${preview.checkCount} prices moved a lot`}
          </p>
          <ul className="mt-1.5 space-y-1.5 text-[14.5px]">
            {preview.checkSample.map((x) => (
              <li key={x.name} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">{x.name}</span>
                <span className="shrink-0 tabular">
                  <span className="text-mist line-through">{usd(x.before)}</span> <b className={cx(x.after < x.before ? "text-coral" : "text-ink")}>{usd(x.after)}</b>
                </span>
              </li>
            ))}
            {preview.checkCount > preview.checkSample.length && <li className="text-mist">and {preview.checkCount - preview.checkSample.length} more</li>}
          </ul>
        </div>
      )}

      {preview.missing > 0 && (
        <label className="mt-3 flex min-h-11 items-center gap-3 text-[14.5px]">
          <input type="checkbox" checked={removeMissing} onChange={(e) => onRemoveMissing(e.target.checked)} className="h-5 w-5 shrink-0 accent-[var(--color-palm)]" />
          <span>
            Also remove {preview.missing} product{preview.missing === 1 ? "" : "s"} not {where}
          </span>
        </label>
      )}

      {details && (
        <details className="group mt-1 text-[14px]">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold text-palm">
            See all changes <span className="transition group-open:rotate-180">⌄</span>
          </summary>
          <div className="space-y-3 pb-1 text-mist">
            {preview.addSample.length > 0 && (
              <div>
                <p className="font-semibold text-ink">New</p>
                <ul>
                  {preview.addSample.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                  {preview.add > preview.addSample.length && <li>and {preview.add - preview.addSample.length} more</li>}
                </ul>
              </div>
            )}
            {preview.otherSample.length > 0 && (
              <div>
                <p className="font-semibold text-ink">Stock and names</p>
                <ul>
                  {preview.otherSample.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                  {preview.otherCount > preview.otherSample.length && <li>and {preview.otherCount - preview.otherSample.length} more</li>}
                </ul>
              </div>
            )}
            {preview.missing > 0 && (
              <div>
                <p className="font-semibold text-ink">Not {where}</p>
                <p>
                  {preview.missingSample.join(", ")}
                  {preview.missing > preview.missingSample.length ? ` and ${preview.missing - preview.missingSample.length} more` : ""}. Kept unless you tick the box above.
                </p>
              </div>
            )}
            {preview.problemCount > 0 && (
              <div>
                <p className="font-semibold text-ink">Skipped ({preview.problemCount})</p>
                <ul>
                  {preview.problems.map((p) => (
                    <li key={`${p.row}-${p.text}`}>{p.text}</li>
                  ))}
                  {preview.problemCount > preview.problems.length && <li>and {preview.problemCount - preview.problems.length} more</li>}
                </ul>
              </div>
            )}
            {preview.shopify && source === "sheet" && preview.notActive > 0 && (
              <p>
                {preview.notActive} draft or archived product{preview.notActive === 1 ? "" : "s"} in Shopify left out.
              </p>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
