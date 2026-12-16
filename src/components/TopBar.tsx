import type { ReactNode } from "react";
import { AccountMenu } from "./AccountMenu";

export function Logo() {
  return (
    <div className="flex items-center gap-2 font-display text-[21px] font-bold tracking-[-0.02em] text-palm">
      <svg width={30} height={24} viewBox="0 0 26 22" aria-hidden>
        <path d="M1 8 L4 2 H22 L25 8 Z" fill="#F2A33A" />
        <path d="M7 2 L5.5 8 M13 2 V8 M19 2 L20.5 8" stroke="#1E4D3A" strokeWidth={2} />
        <path d="M1 8 q3 3 6 0 q3 3 6 0 q3 3 6 0 q3 3 6 0" fill="#F2A33A" />
        <rect x={4} y={11} width={18} height={10} rx={2} fill="#1E4D3A" />
      </svg>
      <span>
        market<b className="font-bold text-coral">BVI</b>
      </span>
    </div>
  );
}

/** Logo left, account chip right. Shown on every signed-in screen. */
export function TopBar({ who, extra }: { who?: string; extra?: ReactNode }) {
  return (
    <header className="print:hidden mx-auto flex w-full max-w-md items-center justify-between px-5 pt-[calc(18px+env(safe-area-inset-top))] pb-1">
      <div className="shrink-0">
        <Logo />
      </div>
      <div className="ml-2 flex min-w-0 items-center gap-2">
        {extra}
        <AccountMenu label={who} />
      </div>
    </header>
  );
}
