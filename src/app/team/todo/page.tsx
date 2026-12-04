"use client";
// Order desk To do (design B v8–v9): every task in the order the day runs,
// with priority filters, a Do next card, fix steps and the playbook.
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { FixSteps, LimitBox, PriChip, TaskCard } from "@/components/team/TaskCard";
import { BLOCKS, dueInfo, PRIN, priOf, SCENARIOS, sortTasks, type Priority } from "@/components/team/tasks";
import { useTeam } from "@/components/team/useTeam";
import { Chevron, Screen, Title, cx } from "@/components/ui";
import { formatDay, formatTimestamp, todayISO } from "@/domain/dates";

export default function TeamTodo() {
  const { tasks, now, orders, ctx } = useTeam();
  const [pf, setPf] = useState<0 | Priority>(0);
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
  const nx = sortTasks(act, now)[0];
  const vis = (k: (typeof tasks)[number]) => !pf || priOf(k, now) === pf;
  const cnt = (n: Priority) => act.filter((t) => priOf(t, now) === n).length;
  const late = act.filter((t) => dueInfo(t.due, now).st === "late").length;
  const soon = act.filter((t) => t.due && dueInfo(t.due, now).st === "now").length;
  const pct = Math.round((done.length / Math.max(1, done.length + act.length)) * 100);

  return (
    <Screen>
      <Title kicker={formatDay(today)}>{act.length ? `${act.length} task${act.length > 1 ? "s" : ""} to do` : "All clear"}</Title>
      <div className="mt-3 mb-0.5 h-2 overflow-hidden rounded bg-line">
        <i className="block h-full rounded bg-palm" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-[13.5px] text-mist">
        {done.length} update{done.length === 1 ? "" : "s"} today
        {late > 0 && (
          <>
            , <b className="text-coral">{late} late</b>
          </>
        )}
        {soon > 0 && `, ${soon} due soon`}
      </p>
      <div className="no-scrollbar mt-3.5 mb-1 flex gap-2 overflow-x-auto">
        {([[0, "All", act.length], [1, "Urgent", cnt(1)], [2, "Today", cnt(2)], [3, "This week", cnt(3)]] as [0 | Priority, string, number][]).map(([n, l, c]) => (
          <button key={n} onClick={() => setPf(n)} className={cx("min-h-10 shrink-0 rounded-full px-3.5 text-[14px] font-semibold", pf === n ? "bg-ink text-white" : "bg-white shadow-[inset_0_0_0_1px_var(--color-line)]")}>
            {l}
            <small className="ml-1 font-medium opacity-70">{c}</small>
          </button>
        ))}
      </div>

      {nx && vis(nx) && (
        <ul>
          <TaskCard t={nx} first ctx={ctx} />
        </ul>
      )}
      {BLOCKS.map(([b, h, w]) => {
        const ts = sortTasks(tasks.filter((t) => t.block === b && t !== nx && vis(t)), now);
        if (!ts.length) return null;
        return (
          <section key={b}>
            <h3 className="mt-[26px] flex items-baseline justify-between text-[18px] font-bold tracking-[-0.01em]">
              <span>{h}</span>
              <small className="font-sans text-[13px] font-medium text-mist">{w}</small>
            </h3>
            <ul>
              {ts.map((t) => (
                <TaskCard key={t.k} t={t} ctx={ctx} />
              ))}
            </ul>
          </section>
        );
      })}
      {!tasks.length && <p className="py-6 text-mist">Nothing to do. New orders, drops and problems appear here as they happen.</p>}
      {pf > 0 && !act.some(vis) && <p className="py-6 text-mist">Nothing {PRIN[pf as Priority].toLowerCase()} right now.</p>}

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
