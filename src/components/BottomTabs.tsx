"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";

export interface Tab {
  href: string;
  label: string;
  icon: string;
  badge?: number;
  exact?: boolean;
}

export function BottomTabs({ tabs }: { tabs: Tab[] }) {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto flex max-w-md">
        {tabs.map((t) => {
          const active = t.exact ? path === t.href : path === t.href || path.startsWith(t.href + "/");
          return (
            <li key={t.href} className="flex-1">
              <Link href={t.href} className={cx("relative flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold", active ? "text-palm" : "text-ink/50")}>
                <span className="text-xl leading-none" aria-hidden>{t.icon}</span>
                {t.label}
                {!!t.badge && (
                  <span className="absolute top-2 left-1/2 ml-2 min-w-5 rounded-full bg-coral px-1.5 text-center text-[11px] leading-5 text-white">{t.badge}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
