"use client";
// "How an order moves": a walkthrough of one order, from the cart to pay day, told for the viewer's role
// (founder, 5/12, for the pilot). Pure story from src/domain/tour.ts — reads and writes no data.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Screen, Title, cx } from "@/components/ui";
import { ROLE_LABEL } from "@/domain/roles";
import { tourFor, type TourPeek } from "@/domain/tour";
import type { Role, Session } from "@/domain/types";
import { useSession } from "@/state/stores";
import { goToStep } from "@/components/demo/tour";

const DEFAULT_ROLE: Record<Session["kind"], Role> = { buyer: "chef", vendor: "vendor_admin", team: "order_desk", driver: "driver" };
const HOME: Record<Session["kind"], string> = { buyer: "/buyer", vendor: "/vendor", team: "/team", driver: "/driver" };
const PICK: Role[] = ["chef", "bartender", "purchasing", "receiver", "accounts", "owner", "vendor_admin", "vendor_staff", "driver", "order_desk"];

export default function TourPage() {
  return (
    <Suspense>
      <Tour />
    </Suspense>
  );
}

function Tour() {
  const session = useSession((s) => s.session);
  const params = useSearchParams();
  const router = useRouter();
  const asked = params.get("role") as Role | null;
  const role: Role = asked && asked in ROLE_LABEL ? asked : (session?.roles?.[0] ?? (session ? DEFAULT_ROLE[session.kind] : "chef"));
  const home = session ? HOME[session.kind] : "/";
  const [onlyMine, setOnlyMine] = useState(false);
  const [i, setI] = useState(0);
  const all = useMemo(() => tourFor(role), [role]);
  const steps = onlyMine ? all.filter((s) => s.mine) : all;
  const step = steps[Math.min(i, steps.length - 1)];
  const last = i >= steps.length - 1;

  const [opening, setOpening] = useState(false);
  const open = async () => {
    if (!step) return;
    setOpening(true);
    await goToStep(all.findIndex((s) => s.id === step.id), role);
  };

  const pickRole = (r: Role) => {
    setI(0);
    router.replace(`/tour?role=${r}`);
  };

  return (
    <Screen className="pb-10">
      <div className="mt-3 flex items-center justify-between">
        <span className="text-[13.5px] font-semibold text-mist">MarketBVI · how an order moves</span>
        <Link href={home} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full bg-white">
          <Icon name="x" size={18} />
        </Link>
      </div>

      <Title kicker={`As ${ROLE_LABEL[role]}`} size="md">
        One order, from the cart to pay day
      </Title>

      <div className="-mx-5 mb-3 flex gap-2 overflow-x-auto px-5 pb-1" role="tablist" aria-label="See it as">
        {PICK.map((r) => (
          <button
            key={r}
            role="tab"
            aria-selected={r === role}
            onClick={() => pickRole(r)}
            className={cx(
              "min-h-10 shrink-0 rounded-full px-3.5 text-[14px] font-semibold",
              r === role ? "bg-ink text-white" : "bg-white text-ink shadow-[0_1px_0_var(--color-line)]",
            )}
          >
            {ROLE_LABEL[r]}
          </button>
        ))}
      </div>

      <label className="mb-3 flex min-h-11 items-center gap-2 text-[14.5px]">
        <input
          type="checkbox"
          className="h-5 w-5 accent-palm"
          checked={onlyMine}
          onChange={(e) => {
            setOnlyMine(e.target.checked);
            setI(0);
          }}
        />
        Only the steps where {ROLE_LABEL[role].toLowerCase()} does something ({all.filter((s) => s.mine).length})
      </label>

      {/* Where we are in the journey */}
      <ol className="mb-3 flex gap-1" aria-label={`Step ${i + 1} of ${steps.length}`}>
        {steps.map((s, n) => (
          <li key={s.id} className="flex-1">
            <button
              onClick={() => setI(n)}
              aria-label={s.title}
              className={cx("block h-2 w-full rounded-full", n === i ? "bg-ink" : s.mine ? "bg-palm/60" : "bg-line")}
            />
          </li>
        ))}
      </ol>

      {step && (
        <section className="rounded-2xl bg-white p-4">
          <p className="text-[13.5px] font-semibold text-mist">
            {i + 1} of {steps.length} · {step.when}
          </p>
          <h2 className="mt-1 text-[24px] leading-tight font-bold tracking-[-0.02em]">{step.title}</h2>
          <p className="mt-2 text-[15.5px] leading-[1.45]">{step.what}</p>

          <Peek peek={step.peek} />

          {step.yours ? (
            <div className={cx("mt-3 rounded-xl px-3.5 py-3", step.mine ? "bg-palm text-white" : "bg-sea")}>
              <p className={cx("text-[12.5px] font-bold tracking-wide uppercase", step.mine ? "text-white/80" : "text-mist")}>
                {step.mine ? "Your part" : "What you see"}
              </p>
              <p className="mt-0.5 text-[15.5px] leading-[1.45] font-semibold">{step.yours}</p>
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-sea px-3.5 py-3 text-[15px] text-mist">Nothing for {ROLE_LABEL[role].toLowerCase()} here.</p>
          )}
          <p className="mt-2.5 text-[13.5px] text-mist">Who does it: {step.who}</p>
        </section>
      )}

      <div className="mt-4">
        <Button size="big" full disabled={opening} onClick={open}>
          {opening ? "Opening the screen…" : "See it on the real screen"}
        </Button>
        <div className="mt-2 flex gap-2">
          <button disabled={i === 0} onClick={() => setI((n) => n - 1)} className="min-h-11 flex-1 text-[15px] font-semibold text-palm disabled:opacity-30">
            Back
          </button>
          {last ? (
            <Link href={home} className="flex min-h-11 flex-1 items-center justify-center text-[15px] font-semibold text-palm">
              {session ? "Back to the app" : "Done"}
            </Link>
          ) : (
            <button onClick={() => setI((n) => n + 1)} className="min-h-11 flex-1 text-[15px] font-semibold text-palm">
              Next step
            </button>
          )}
        </div>
      </div>
      <p className="mt-4 text-center text-[13px] text-mist">
        The real screens open with an example order. Try every button: nothing real changes, and Leave brings you back.
      </p>
    </Screen>
  );
}

/** A small piece of what the phone shows at this step. */
function Peek({ peek }: { peek: TourPeek }) {
  if (peek.kind === "text")
    return (
      <div className="mt-3 rounded-xl bg-sand/60 p-3">
        <p className="text-[12.5px] font-semibold text-mist">Text from {peek.from}</p>
        <p className="mt-1 max-w-[90%] rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-[14.5px] leading-[1.4]">{peek.body}</p>
      </div>
    );
  return (
    <div className="mt-3 rounded-xl border border-line bg-sea/50 p-3" aria-label="Example screen">
      <p className="text-[14.5px] font-bold">{peek.title}</p>
      <ul className="mt-1 space-y-0.5 text-[14px]">
        {peek.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {peek.button && (
        <span className="mt-2 inline-flex min-h-9 items-center rounded-lg bg-palm/85 px-3 text-[13.5px] font-semibold text-white">{peek.button}</span>
      )}
    </div>
  );
}
