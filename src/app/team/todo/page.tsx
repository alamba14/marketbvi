"use client";
// Order desk To do (redesign 6/12): the day at a glance (one tile per stage), then one short row per task in
// the order to do them. Tap a row for the details and actions; tap a stage to see only that stage.
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { FixSteps, LimitBox, PriChip, TaskCard } from "@/components/team/TaskCard";
import { BLOCKS, dueInfo, SCENARIOS, sortTasks, type Block } from "@/components/team/tasks";
import { useTeam } from "@/components/team/useTeam";
import { Chevron, Screen, Title, cx } from "@/components/ui";
import { formatDay, formatTimestamp, todayISO } from "@/domain/dates";

const SHORT: Record<Block, string> = {
  confirm: "Vendors to confirm",
  answer: "Chefs to answer",
  drops: "Morning drops",
  ferry: "Departures",
  spanish: "Spanish Town",
  gun: "Gun Creek",
  checkin: "Check-ins",
  problems: "Problems",
  pay: "Pay day",
};

export default function TeamTodo() {
  const { tasks, now, orders, ctx } = useTeam();
  const [stage, setStage] = useState<Block | null>(null);
  const [openK, setOpenK] = useState<string | null | undefined>(undefined); // undefined = "Do next" open
  const [playbook, setPlaybook] = useState(false);
  const [pb, setPb] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);

  // Morning drops are routine until they're late; a late drop is a task like any other.
  const act = tasks.filter((t) => t.kind !== "drops" || dueInfo(t.due, now).st === "late");
  const today = todayISO(now);
  const done = orders
    .flatMap((o) => o.events.map((e) => ({ ...e, orderId: o.id })))
    .filter((e) => e.who.startsWith("MarketBVI") && todayISO(new Date(e.at)) === today)
    .sort((a, b) => b.at.localeCompare(a.at));
  const sorted = sortTasks(tasks, now);
  const nx = sorted[0];
  const late = act.filter((t) => dueInfo(t.due, now).st === "late").length;
  const soon = act.filter((t) => t.due && dueInfo(t.due, now).st === "now").length;
  const isOpen = (k: string) => (openK === undefined ? k === nx?.k : openK === k);
  const toggle = (k: string) => setOpenK(isOpen(k) ? null : k);

  // The day at a glance: one tile per stage that has something on it, worst first in colour.
  const stages = BLOCKS.map(([b, h, w]) => {
    const ts = tasks.filter((t) => t.block === b);
    const st = ts.some((t) => dueInfo(t.due, now).st === "late") ? "late" : ts.some((t) => t.due && dueInfo(t.due, now).st === "now") ? "now" : "later";
    return { b, h, w, n: ts.length, st };
  }).filter((x) => x.n > 0);
  const shown = stage ? sorted.filter((t) => t.block === stage) : sorted;

  return (
    <Screen>
      <Title kicker={formatDay(today)}>{act.length ? `${act.length} to do` : "All clear"}</Title>
      <p className="-mt-1 text-[14.5px] text-mist">
        {late > 0 && <b className="text-coral">{late} late · </b>}
        {soon > 0 && <b className="text-mango-ink">{soon} due soon · </b>}
        {done.length} done today
      </p>

      {stages.length > 0 && (
        <div className="no-scrollbar -mx-5 mt-3.5 flex gap-2 overflow-x-auto px-5 pb-1" role="tablist" aria-label="Stages">
          {stages.map((x) => (
            <button
              key={x.b}
              role="tab"
              aria-selected={stage === x.b}
              onClick={() => {
                setStage(stage === x.b ? null : x.b);
                setOpenK(null);
              }}
              className={cx(
                "min-h-[62px] w-[118px] shrink-0 rounded-2xl px-3 py-2 text-left",
                stage === x.b ? "bg-ink text-white" : x.st === "late" ? "bg-coral-soft" : x.st === "now" ? "bg-mango-soft" : "bg-white",
              )}
            >
              <b className={cx("block font-display text-[22px] leading-none", stage !== x.b && x.st === "late" && "text-coral")}>{x.n}</b>
              <span className="mt-1 block text-[12.5px] leading-[1.2] font-semibold">{SHORT[x.b]}</span>
            </button>
          ))}
        </div>
      )}

      {stage && (
        <p className="mt-2 flex items-center justify-between text-[13.5px] text-mist">
          <span>
            {BLOCKS.find(([b]) => b === stage)?.[1]} · {BLOCKS.find(([b]) => b === stage)?.[2]}
          </span>
          <button onClick={() => setStage(null)} className="min-h-10 font-semibold text-palm">
            Show all
          </button>
        </p>
      )}

      <ul className="mt-2">
        {shown.map((t) => (
          <TaskCard key={t.k} t={t} first={t === nx && !stage} ctx={ctx} expanded={isOpen(t.k)} onToggle={() => toggle(t.k)} />
        ))}
      </ul>
      {!tasks.length && <p className="py-6 text-mist">Nothing to do. New orders, drops and problems appear here as they happen.</p>}

      <button onClick={() => setPlaybook(!playbook)} aria-expanded={playbook} className="mt-4 flex min-h-14 w-full items-center gap-2.5 border-b border-line px-0.5 py-4 text-left font-semibold">
        <span className="flex-1">When something goes wrong</span>
        <b className="font-semibold text-mist">{SCENARIOS.length}</b>
        <Chevron down={playbook} />
      </button>
      {playbook && (
        <ul className="my-1.5">
          {SCENARIOS.map(([k, h]) => (
            <li key={k} className="my-2 rounded-card bg-white px-4 py-0.5">
              <button onClick={() => setPb(pb === k ? null : k)} className="flex min-h-12 w-full items-center gap-2.5 py-3 text-left text-[15px] font-semibold">
                <PriChip kind={k} />
                <span className="flex-1">{h}</span>
                <Chevron down={pb === k} />
              </button>
              {pb === k && (
                <div className="pb-2">
                  <LimitBox kind={k} />
                  <FixSteps kind={k} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <button onClick={() => setDoneOpen(!doneOpen)} aria-expanded={doneOpen} className="flex min-h-14 w-full items-center gap-2.5 border-b border-line px-0.5 py-4 text-left font-semibold">
        <span className="flex-1">Done today</span>
        <b className="font-semibold text-mist">{done.length}</b>
        <Chevron down={doneOpen} />
      </button>
      {doneOpen && (
        <ul className="my-2 rounded-card bg-white px-4">
          {done.length ? (
            done.map((e, i) => (
              <li key={i} className="flex items-center gap-2.5 border-b border-line py-3.5 last:border-b-0">
                <span className="flex-1">
                  {e.text}
                  <em className="block text-[13.5px] text-mist not-italic">
                    {e.orderId} · {formatTimestamp(e.at)}
                  </em>
                </span>
                <Icon name="check" size={16} className="text-palm" />
              </li>
            ))
          ) : (
            <li className="py-3.5">Nothing yet.</li>
          )}
        </ul>
      )}
    </Screen>
  );
}
