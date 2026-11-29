"use client";
import { dayChip } from "@/domain/dates";
import { cx } from "./ui";

/** Pick a delivery day (team and driver screens). */
export function DayChips({ days, value, onChange }: { days: string[]; value: string; onChange: (d: string) => void }) {
  if (days.length <= 1) return null;
  return (
    <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {days.map((d) => {
        const c = dayChip(d);
        return (
          <button key={d} onClick={() => onChange(d)} className={cx("flex h-14 w-16 shrink-0 flex-col items-center justify-center rounded-xl border", d === value ? "border-ink bg-ink text-white" : "border-line bg-white")}>
            <span className="text-xs font-semibold opacity-80">{c.top}</span>
            <span className="font-display font-bold">{c.bottom}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Delivery days that have live vendor orders, today first if any, then upcoming. */
export function deliveryDaysOf(dates: string[], today: string): { days: string[]; first: string } {
  const days = [...new Set(dates)].sort();
  const upcoming = days.filter((d) => d >= today);
  return { days: upcoming.length ? upcoming : days, first: upcoming[0] ?? days[days.length - 1] ?? today };
}
