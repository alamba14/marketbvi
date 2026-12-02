import { chain } from "@/domain/delivery";
import type { VendorOrder } from "@/domain/types";
import { cx } from "./ui";

/** Packed › Dropped › Ferry › Spanish Town › Gun Creek › Checked in — green when it matches, coral "n of N" when not. */
export function BoxChain({ vo, compact }: { vo: VendorOrder; compact?: boolean }) {
  const steps = chain(vo);
  const packed = vo.boxesPacked ?? 0;
  return (
    <ol className={cx("flex gap-1", compact ? "mt-1" : "mt-3")} aria-label="Box count at each step">
      {steps.map((s) => (
        <li
          key={s.stage}
          title={[s.label, s.by, s.receiver].filter(Boolean).join(" · ")}
          className={cx(
            "flex min-w-0 flex-1 flex-col items-center rounded-lg px-0.5 py-1 text-center",
            s.ok === null ? "bg-sea text-ink/40" : s.ok ? "bg-palm-soft text-palm" : "bg-coral/15 text-coral",
          )}
        >
          <span className="font-display text-base leading-tight font-bold">
            {s.count === null ? "·" : s.ok || s.stage === "packed" ? s.count : `${s.count} of ${packed}`}
          </span>
          {!compact && <span className="w-full text-[10px] leading-[1.1] font-semibold">{s.short}</span>}
        </li>
      ))}
    </ol>
  );
}
