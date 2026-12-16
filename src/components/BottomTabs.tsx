"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";
import { cx } from "./ui";

export interface Tab {
  href: string;
  label: string;
  icon: IconName;
  badge?: number;
  exact?: boolean;
}

export function BottomTabs({ tabs }: { tabs: Tab[] }) {
  const path = usePathname();
  return (
    <nav className="print:hidden fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/94 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
      <ul className="mx-auto flex max-w-md">
        {tabs.map((t) => {
          const active = t.exact ? path === t.href : path === t.href || path.startsWith(t.href + "/");
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cx("relative flex h-16 flex-col items-center justify-center gap-0.5 text-[12.5px] font-semibold", active ? "text-palm" : "text-mist")}
              >
                <Icon name={t.icon} />
                {t.label}
                {active && <span className="absolute bottom-1 h-[5px] w-[5px] rounded-full bg-mango" />}
                {!!t.badge && (
                  <span className="absolute top-1.5 left-[calc(50%+6px)] grid h-[18px] min-w-[18px] place-items-center rounded-full bg-coral px-[5px] text-[11px] font-bold text-white">{t.badge}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
