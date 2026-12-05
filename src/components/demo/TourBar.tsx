"use client";
// The walkthrough's bar on top of every real screen: which step, what happens, your part, Back / Next / Leave.
import { useEffect, useRef, useState } from "react";
import { ROLE_LABEL } from "@/domain/roles";
import { tourFor } from "@/domain/tour";
import { Icon } from "../Icon";
import { cx } from "../ui";
import { exitTour, goToStep, SCREEN_OF, tourState, type TourState } from "./tour";

export function TourBar() {
  const [s, setS] = useState<TourState | null>(null);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [h, setH] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => setS(tourState()), []);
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
  const go = async (i: number) => {
    setBusy(true);
    await goToStep(i);
  };
  return (
    <>
      <div ref={bar} className="fixed inset-x-0 top-0 z-50 bg-ink text-white shadow-lg" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto max-w-md px-3 py-2">
          <div className="flex items-center gap-2">
            <button onClick={() => setOpen((o) => !o)} className="flex min-h-11 flex-1 items-center gap-2 text-left" aria-expanded={open}>
              <span className="rounded-full bg-mango px-2 py-0.5 text-[12px] font-bold text-ink">
                {s.step + 1}/{steps.length}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[15px]">{step.title}</b>
                <span className="block truncate text-[12.5px] text-white/70">Example · {SCREEN_OF[step.id]}</span>
              </span>
              <Icon name="down" size={16} className={cx(open && "rotate-180")} />
            </button>
            <button onClick={exitTour} className="min-h-11 rounded-xl px-2.5 text-[13.5px] font-semibold text-white/85" aria-label="Leave the walkthrough">
              Leave
            </button>
          </div>
          {open && (
            <div className="pb-1">
              <p className="text-[13.5px] leading-[1.4] text-white/85">
                {step.when}. {step.what}
              </p>
              {step.yours && (
                <p className={cx("mt-1.5 rounded-lg px-2.5 py-1.5 text-[13.5px] leading-[1.4]", step.mine ? "bg-palm font-semibold" : "bg-white/10")}>
                  {step.mine ? "Your part" : `As ${ROLE_LABEL[s.role].toLowerCase()}`}: {step.yours}
                </p>
              )}
              <p className="mt-1.5 text-[12.5px] text-white/60">Try the buttons: it&rsquo;s example data, nothing real changes.</p>
            </div>
          )}
          <div className="mt-1 flex gap-2">
            <button disabled={busy || s.step === 0} onClick={() => go(s.step - 1)} className="min-h-11 flex-1 rounded-xl bg-white/10 text-[14.5px] font-semibold disabled:opacity-40">
              Back
            </button>
            {s.step < steps.length - 1 ? (
              <button disabled={busy} onClick={() => go(s.step + 1)} className="min-h-11 flex-[2] rounded-xl bg-mango text-[14.5px] font-bold text-ink disabled:opacity-60">
                {busy ? "Opening…" : `Next: ${steps[s.step + 1].title}`}
              </button>
            ) : (
              <button onClick={exitTour} className="min-h-11 flex-[2] rounded-xl bg-mango text-[14.5px] font-bold text-ink">
                Finish
              </button>
            )}
          </div>
        </div>
      </div>
      {/* keeps the screen's own top bar visible under the walkthrough bar */}
      <div aria-hidden style={{ height: h }} />
    </>
  );
}
