import Link from "next/link";
import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";

// Design B primitives: white cards on pale sea, no borders, mist for quiet text,
// Bricolage for big statements, one palm button per screen.

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cx("mx-auto w-full max-w-md px-5 pt-1 pb-36", className)}>{children}</main>;
}

/** Big greeting / screen title: quiet line above, large Bricolage heading. */
export function Title({ kicker, children, right, sub, size = "lg" }: { kicker?: ReactNode; children: ReactNode; right?: ReactNode; sub?: ReactNode; size?: "lg" | "md" | "money" }) {
  return (
    <header className="mt-5 mb-3.5 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {kicker && <p className="text-[15px] text-mist">{kicker}</p>}
        <h1
          className={cx(
            "mt-1 mb-0.5 font-bold tracking-[-0.025em]",
            size === "lg" && "text-[36px] leading-[1.04]",
            size === "md" && "text-[28px] leading-[1.12]",
            size === "money" && "text-[48px] leading-[1.04] tabular",
          )}
        >
          {children}
        </h1>
        {sub && <p className="text-[15px] text-mist">{sub}</p>}
      </div>
      {right}
    </header>
  );
}

/** Small quiet heading between blocks ("2 vendors", "On the way"). */
export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <h3 className="mt-6 mb-2.5 flex items-baseline justify-between gap-3 font-sans text-[15px] font-semibold tracking-normal text-mist">
      <span>{children}</span>
      {right}
    </h3>
  );
}

/** Group heading in Bricolage ("Seafood", "RiteWay"). */
export function GroupHeading({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <h3 className="mt-6 flex items-baseline justify-between gap-2.5 text-[20px] font-bold tracking-[-0.015em]">
      <span>{children}</span>
      {right && <span className="font-sans text-[13.5px] font-medium tracking-normal text-mist">{right}</span>}
    </h3>
  );
}

export function Card({ children, className, ...rest }: ComponentProps<"section">) {
  return (
    <section className={cx("rounded-card p-4", !className?.includes("bg-") && "bg-white", className)} {...rest}>
      {children}
    </section>
  );
}

/** White rounded list with hairlines between rows. */
export function List({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cx("rounded-card bg-white px-4 [&>li]:border-b [&>li]:border-line [&>li:last-child]:border-b-0", className)}>{children}</ul>;
}

/** Palm (or mango) banner with one action: "3 changes to your Tuesday order · Review". */
export function ActionBanner({ tone = "palm", children, action, href }: { tone?: "palm" | "mango" | "coral"; children: ReactNode; action: string; href: string }) {
  return (
    <div
      className={cx(
        "my-2.5 flex items-center gap-3.5 rounded-card py-4 pr-4 pl-[18px]",
        tone === "palm" && "bg-palm text-white",
        tone === "mango" && "bg-mango text-ink",
        tone === "coral" && "bg-coral text-white",
      )}
    >
      <p className="flex-1 text-[16.5px] leading-[1.3] font-semibold">{children}</p>
      <Link href={href} className={cx("inline-flex min-h-11 items-center rounded-2xl px-[18px] text-[16px] font-semibold whitespace-nowrap", tone === "mango" ? "bg-ink text-white" : "bg-white text-palm")}>
        {action}
      </Link>
    </div>
  );
}

type BtnProps = { variant?: "primary" | "secondary" | "ghost" | "light"; full?: boolean; size?: "md" | "sm" | "big" } & ComponentProps<"button">;

const btn = (variant: BtnProps["variant"], full?: boolean, size: BtnProps["size"] = "md") =>
  cx(
    "inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap transition active:scale-[0.98] disabled:opacity-35 disabled:active:scale-100",
    size === "md" && "min-h-12 rounded-2xl px-[18px] text-[16px]",
    size === "sm" && "min-h-11 rounded-xl px-3.5 text-[14.5px]",
    size === "big" && "my-3.5 min-h-14 w-full rounded-[18px] px-5 text-[17px]",
    variant === "primary" && "bg-palm text-white hover:bg-palm-dark",
    variant === "secondary" && "bg-transparent text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]",
    variant === "light" && "bg-white text-palm",
    variant === "ghost" && "text-palm underline underline-offset-[3px]",
    full && "w-full",
  );

export function Button({ variant = "primary", full, size, className, ...rest }: BtnProps) {
  return <button className={cx(btn(variant, full, size), className)} {...rest} />;
}

export function ButtonLink({ variant = "primary", full, size, className, ...rest }: { variant?: BtnProps["variant"]; full?: boolean; size?: BtnProps["size"] } & ComponentProps<typeof Link>) {
  return <Link className={cx(btn(variant, full, size), className)} {...rest} />;
}

export function Pill({ tone = "grey", children }: { tone?: "grey" | "palm" | "mango" | "coral" | "sand" | "ink"; children: ReactNode }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-[9px] py-0.5 text-[12.5px] font-bold whitespace-nowrap",
        tone === "grey" && "bg-sea text-mist",
        tone === "palm" && "bg-palm-soft text-palm",
        tone === "mango" && "bg-mango-soft text-mango-ink",
        tone === "coral" && "bg-coral-soft text-coral",
        tone === "sand" && "bg-sand text-ink/80",
        tone === "ink" && "bg-ink text-white",
      )}
    >
      {children}
    </span>
  );
}

/** − n + with 44 px targets. At 0 it is just a palm +. */
export function Stepper({
  value, onChange, unit, disabled, max, zeroAsAdd = true, typeable = false,
}: {
  value: number; onChange: (n: number) => void; unit?: string; disabled?: boolean; max?: number; zeroAsAdd?: boolean;
  /** Tap the number to type a quantity (big orders, items by weight). */
  typeable?: boolean;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  const sq = "grid h-11 w-11 place-items-center rounded-xl text-[20px] font-semibold";
  if (value === 0 && zeroAsAdd) {
    return (
      <button disabled={disabled} onClick={() => onChange(1)} aria-label="Add" className={cx(sq, "bg-palm text-white disabled:opacity-30")}>
        +
      </button>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <button onClick={() => onChange(Math.max(0, value - 1))} disabled={value <= 0} aria-label="Less" className={cx(sq, "bg-white text-palm shadow-[inset_0_0_0_1.5px_var(--color-line)] disabled:opacity-30")}>
        −
      </button>
      <div className="min-w-7 text-center leading-tight">
        {typing !== null ? (
          <input
            autoFocus
            inputMode="decimal"
            value={typing}
            onChange={(e) => setTyping(e.target.value.replace(/[^\d.]/g, ""))}
            onBlur={() => {
              const n = Math.max(0, Math.min(Number(typing) || 0, max ?? Infinity));
              setTyping(null);
              if (n !== value) onChange(n);
            }}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            aria-label="Quantity"
            className="h-9 w-14 rounded-lg bg-sea text-center tabular font-bold"
          />
        ) : typeable ? (
          // 44 px to tap (the number and its unit), reaching into the gaps beside − and + so the row doesn't grow.
          <button onClick={() => setTyping(String(value))} aria-label={`Quantity ${value}${unit ? ` ${unit}` : ""}, tap to type`} className="-mx-1.5 flex min-h-11 min-w-11 flex-col items-center justify-center px-1.5">
            <span className="tabular font-bold underline decoration-line decoration-dotted underline-offset-4">{value}</span>
            {unit && <span className="-mt-0.5 text-[10.5px] text-mist">{unit}</span>}
          </button>
        ) : (
          <div className="tabular font-bold">{value}</div>
        )}
        {unit && (typing !== null || !typeable) && <div className="-mt-0.5 text-[10.5px] text-mist">{unit}</div>}
      </div>
      <button onClick={() => onChange(value + 1)} disabled={disabled || (max !== undefined && value >= max)} aria-label="More" className={cx(sq, "bg-palm text-white disabled:opacity-30")}>
        +
      </button>
    </div>
  );
}

export function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className={cx("flex justify-between gap-3 py-[5px]", strong && "mt-2 border-t-[1.5px] border-ink pt-3 font-display text-[22px] font-bold")}>
      <span className={strong ? "" : "text-mist"}>{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
}

/** A label with a small "i": hover (computer) or tap (phone) shows the explanation. */
export function InfoLabel({ children, info }: { children: ReactNode; info: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex items-center gap-1">
      {children}
      <button
        type="button"
        title={info}
        aria-label={info}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onBlur={() => setOpen(false)}
        className="-my-3 -mr-2 grid h-11 w-11 place-items-center"
      >
        <span className="grid h-[18px] w-[18px] place-items-center rounded-full border-[1.5px] border-mist text-[11px] leading-none font-bold text-mist">i</span>
      </button>
      {open && (
        <span role="tooltip" className="absolute top-full left-0 z-40 mt-1 w-64 rounded-xl bg-ink px-3 py-2 text-[13.5px] font-normal text-white shadow-lg">
          {info}
        </span>
      )}
    </span>
  );
}

/** Tappable row with a chevron. */
export function RowLink({ href, children, value }: { href: string; children: ReactNode; value?: ReactNode }) {
  return (
    <Link href={href} className="flex min-h-14 w-full items-center gap-2.5 border-b border-line px-0.5 py-4 font-semibold">
      <span className="flex-1">{children}</span>
      {value !== undefined && <b className="font-semibold text-mist tabular">{value}</b>}
      <Chevron />
    </Link>
  );
}

export function Chevron({ down }: { down?: boolean }) {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-mist">
      <path d={down ? "m6 9 6 6 6-6" : "m9 6 6 6-6 6"} />
    </svg>
  );
}

/** Five-segment progress bar (Ordered › Confirmed › On the way › Arrived › Checked in). */
export function StageBar({ steps, done, late }: { steps: number; done: number; late?: boolean }) {
  return (
    <div className="flex gap-1" aria-hidden>
      {Array.from({ length: steps }, (_, i) => (
        <i key={i} className={cx("h-[5px] flex-1 rounded-[3px]", i < done || done >= steps ? "bg-palm" : i === done ? (late ? "bg-coral" : "bg-mango") : "bg-line")} />
      ))}
    </div>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="py-8 text-center">
      {icon && <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-white text-palm">{icon}</div>}
      <p className="font-display text-xl font-bold">{title}</p>
      {children && <div className="mt-2 text-mist">{children}</div>}
    </div>
  );
}

/** Fixed bar above the tabs for the one main action. */
export function BottomAction({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-10 bg-gradient-to-t from-sea via-sea/95 to-transparent px-5 pt-5 pb-3">
      <div className="mx-auto max-w-md">{children}</div>
    </div>
  );
}
