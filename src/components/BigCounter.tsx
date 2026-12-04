"use client";
import { cx } from "./ui";

/** Box counter for hand-overs: starts where the caller says (0 for a fresh count), big tap targets. */
export function BigCounter({ value, onChange, expected, label = "boxes" }: { value: number; onChange: (n: number) => void; expected?: number; label?: string }) {
  const off = expected !== undefined && value !== expected;
  return (
    <div className="flex items-center gap-3">
      <button onClick={() => onChange(Math.max(0, value - 1))} aria-label="One less" className="grid h-14 w-14 place-items-center rounded-2xl border bg-white text-3xl text-palm">
        −
      </button>
      <div className="min-w-20 text-center">
        <div className={cx("font-display text-4xl leading-none font-bold", off ? "text-coral" : "text-ink")}>{value}</div>
        <div className="text-xs text-mist">
          {label === "boxes" && value === 1 ? "box" : label}
          {expected !== undefined && ` · expected ${expected}`}
        </div>
      </div>
      <button onClick={() => onChange(value + 1)} aria-label="One more" className="grid h-14 w-14 place-items-center rounded-2xl bg-palm text-3xl text-white">
        +
      </button>
    </div>
  );
}
