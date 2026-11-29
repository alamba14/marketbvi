import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cx("mx-auto w-full max-w-md px-4 pt-5 pb-32", className)}>{children}</main>;
}

export function Title({ kicker, children, right }: { kicker?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <header className="mb-4 flex items-end justify-between gap-3">
      <div>
        {kicker && <p className="text-sm font-medium text-ink/60">{kicker}</p>}
        <h1 className="text-[28px] leading-tight font-bold">{children}</h1>
      </div>
      {right}
    </header>
  );
}

export function Card({ children, className, ...rest }: ComponentProps<"section">) {
  return (
    <section className={cx("rounded-2xl border border-line p-4 shadow-[0_1px_0_rgba(18,52,59,0.04)]", !className?.includes("bg-") && "bg-white", className)} {...rest}>
      {children}
    </section>
  );
}

type BtnProps = { variant?: "primary" | "secondary" | "ghost"; full?: boolean } & ComponentProps<"button">;

const btn = (variant: BtnProps["variant"], full?: boolean) =>
  cx(
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-[15px] font-semibold transition active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100",
    variant === "primary" && "bg-palm text-white hover:bg-palm-dark",
    variant === "secondary" && "border border-palm/25 bg-white text-palm hover:bg-sea",
    variant === "ghost" && "text-palm hover:bg-white/60",
    full && "w-full",
  );

export function Button({ variant = "primary", full, className, ...rest }: BtnProps) {
  return <button className={cx(btn(variant, full), className)} {...rest} />;
}

export function ButtonLink({ variant = "primary", full, className, ...rest }: { variant?: BtnProps["variant"]; full?: boolean } & ComponentProps<typeof Link>) {
  return <Link className={cx(btn(variant, full), className)} {...rest} />;
}

export function Pill({ tone = "grey", children }: { tone?: "grey" | "palm" | "mango" | "coral" | "sand"; children: ReactNode }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        tone === "grey" && "bg-sea text-ink/70",
        tone === "palm" && "bg-palm/10 text-palm",
        tone === "mango" && "bg-mango/20 text-[#8a560f]",
        tone === "coral" && "bg-coral/10 text-coral",
        tone === "sand" && "bg-sand text-ink/80",
      )}
    >
      {children}
    </span>
  );
}

export function Stepper({
  value, onChange, unit, disabled, max, zeroAsAdd = true,
}: { value: number; onChange: (n: number) => void; unit: string; disabled?: boolean; max?: number; zeroAsAdd?: boolean }) {
  if (value === 0 && zeroAsAdd) {
    return (
      <button
        disabled={disabled}
        onClick={() => onChange(1)}
        aria-label="Add"
        className="grid h-11 w-11 place-items-center rounded-xl bg-palm text-2xl leading-none text-white disabled:bg-ink/15"
      >
        +
      </button>
    );
  }
  return (
    <div className="flex items-center rounded-xl border border-palm/25 bg-white">
      <button onClick={() => onChange(Math.max(0, value - 1))} disabled={value <= 0} aria-label="Less" className="grid h-11 w-10 place-items-center text-xl text-palm disabled:text-ink/20">−</button>
      <div className="min-w-10 text-center leading-tight">
        <div className="font-display text-lg font-bold">{value}</div>
        <div className="-mt-0.5 text-[10px] text-ink/55">{unit}</div>
      </div>
      <button onClick={() => onChange(value + 1)} disabled={max !== undefined && value >= max} aria-label="More" className="grid h-11 w-10 place-items-center text-xl text-palm disabled:text-ink/20">+</button>
    </div>
  );
}

export function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className={cx("flex justify-between gap-3 py-1 text-[15px]", strong && "pt-2 font-bold")}>
      <span className={strong ? "" : "text-ink/70"}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Card className="py-10 text-center">
      <p className="font-display text-xl font-bold">{title}</p>
      {children && <div className="mt-2 text-ink/65">{children}</div>}
    </Card>
  );
}
