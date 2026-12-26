"use client";
// The walkthrough's bar on top of every real screen: step, one line on what happens, your part, ‹ › ✕.
// Tap the title for the list of steps and to see it as another role. No reloads: screens switch in place.
import { usePathname, useRouter } from "next/navigation";
import { TOUR_KEY } from "@/lib/supabase";
import { useEffect, useRef, useState } from "react";
import { ROLE_LABEL } from "@/domain/roles";
import { tourFor } from "@/domain/tour";
import type { Role } from "@/domain/types";
import { Icon } from "../Icon";
import { cx } from "../ui";
import { tourExpired } from "@/state/tour";
import { exitTour, goToStep, screenOf, tourState, type TourState } from "./tour";

const ROLES: Role[] = ["chef", "bartender", "purchasing", "receiver", "accounts", "owner", "vendor_admin", "vendor_staff", "driver", "order_desk"];

export function TourBar() {
  const router = useRouter();
  const [s, setS] = useState<TourState | null>(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [h, setH] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => {
    const t = tourState();
    // Unused for two hours (or stuck from before): leave it, with the person's own sign-in and data back.
    if (t && tourExpired(t)) return exitTour();
    setS(t);
  }, [path]);
  useEffect(() => {
    if (!bar.current) return;
    const ro = new ResizeObserver(([e]) => setH(e.target.getBoundingClientRect().height));
    ro.observe(bar.current);
    return () => ro.disconnect();
  }, [s]);
  if (!s) return null;
  const steps = tourFor(s.role);
  const step = steps[s.step];
  if (!step) return null;

  const go = async (i: number, role = s.role) => {
    setBusy(true);
    setMenu(false);
    try {
      await goToStep(i, role, (path) => router.push(path));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
    setS(tourState());
    setBusy(false);
    window.scrollTo(0, 0);
  };
  const setRole = (role: Role) => {
    const next = { ...s, role };
    localStorage.setItem(TOUR_KEY, JSON.stringify(next));
    setS(next);
  };

  return (
    <>
      <div ref={bar} className="fixed inset-x-0 top-0 z-50 bg-ink text-white shadow-lg" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto max-w-md px-3 pt-2 pb-2.5">
          <div className="flex items-center gap-1">
            <button disabled={busy || s.step === 0} onClick={() => go(s.step - 1)} aria-label="Back" className="grid h-11 w-10 shrink-0 place-items-center rounded-xl disabled:opacity-30">
              <Icon name="chev" size={18} className="rotate-180" />
            </button>
            <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} className="min-h-11 min-w-0 flex-1 text-left">
              <span className="block truncate text-[15.5px] font-bold">
                {s.step + 1}/{steps.length} · {step.title}
              </span>
              <span className="block truncate text-[12.5px] text-white/65">
                {screenOf(step.id, s.role)} · as {ROLE_LABEL[s.role].toLowerCase()} ▾
              </span>
            </button>
            {s.step < steps.length - 1 ? (
              <button disabled={busy} onClick={() => go(s.step + 1)} className="h-11 shrink-0 rounded-xl bg-mango px-3.5 text-[15px] font-bold text-ink disabled:opacity-60">
                {busy ? "…" : "Next"}
              </button>
            ) : (
              <button onClick={exitTour} className="h-11 shrink-0 rounded-xl bg-mango px-3.5 text-[15px] font-bold text-ink">
                Done
              </button>
            )}
            <button onClick={exitTour} aria-label="Leave the example" className="grid h-11 w-10 shrink-0 place-items-center rounded-xl text-white/80">
              <Icon name="x" size={18} />
            </button>
          </div>
          <p className="mt-1 px-1 text-[14px] leading-[1.35] text-white/85">{step.line}</p>
          {err && <p className="mt-1 px-1 text-[13.5px] font-semibold text-mango">That step couldn&rsquo;t open: {err}</p>}
          {step.yours && <p className="mt-1.5 rounded-lg bg-palm px-2.5 py-1.5 text-[14px] leading-[1.35] font-semibold">You: {step.yours}</p>}

          {menu && (
            <div className="mt-2 rounded-xl bg-white/10 p-2">
              <ol className="grid grid-cols-2 gap-1">
                {steps.map((x, n) => (
                  <li key={x.id}>
                    <button
                      onClick={() => go(n)}
                      className={cx("min-h-11 w-full rounded-lg px-2 text-left text-[13px] font-semibold", n === s.step ? "bg-white text-ink" : x.mine ? "bg-palm" : "bg-white/5")}
                    >
                      {n + 1}. {x.title}
                    </button>
                  </li>
                ))}
              </ol>
              <p className="mt-2 px-1 text-[12.5px] text-white/65">See it as</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {ROLES.map((r) => (
                  <button
                    key={r}
                    onClick={() => setRole(r)}
                    className={cx("min-h-11 rounded-full px-2.5 text-[12.5px] font-semibold", r === s.role ? "bg-mango text-ink" : "bg-white/10")}
                  >
                    {ROLE_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <div aria-hidden style={{ height: h }} />
    </>
  );
}
