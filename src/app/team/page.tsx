"use client";
// Order desk, first screen (design B v10): every order by stage — who acts, by when,
// and the critical facts at each stage. Tasks for several orders sit at the top of a stage.
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { IslandMap, mapLeg } from "@/components/IslandMap";
import { TaskCard } from "@/components/team/TaskCard";
import { dueInfo, friendlyTimeOf, KIND_STAGE, rel, ROUTE_SHORT, STAGE_INDEX, STAGES, stageOf, type StageKey, type Task } from "@/components/team/tasks";
import { useTeam } from "@/components/team/useTeam";
import { Chevron, Screen, Title, cx } from "@/components/ui";
import { pendingCount, ruleName } from "@/domain/answers";
import { addDays, dayChip, orderDay, formatDay, todayISO, tortolaInstant, friendlyTime } from "@/domain/dates";
import { finalGoods } from "@/domain/answers";
import { usd } from "@/domain/money";
import { barge, deliverySettings, plannerSettings, speedys } from "@/domain/settings";
import { payDateFor } from "@/domain/settle";
import type { Order, VendorOrder } from "@/domain/types";

const GROUP_KINDS = new Set(["confirm", "drops", "ferry", "barge", "collect", "pay"]);
const multi = (t: Task) => GROUP_KINDS.has(t.kind) && new Set(t.orderIds).size > 1;
const dshort = (iso: string) => {
  const c = dayChip(iso);
  return `${c.top} ${c.bottom}`;
};

const voState = (vo: VendorOrder): ["" | "wait" | "bad", string] => {
  if (vo.status === "sent") return ["wait", "Not confirmed"];
  if (vo.status === "removed") return ["", "Removed"];
  const last = [...vo.checkpoints].reverse()[0];
  if (last && vo.boxesPacked !== null && last.count !== vo.boxesPacked) return ["bad", "Count off"];
  const short = vo.lines.filter((l) => l.qtyConfirmed !== null && l.qtyConfirmed < l.qtyOrdered).length;
  const label: Record<VendorOrder["status"], string> = {
    sent: "Not confirmed", confirmed: "Confirmed", confirmed_with_changes: "Confirmed", dropped: vo.shipment.route === "barge" ? "At Trellis Bay" : vo.shipment.route === "vendor_delivers" ? "Delivered by vendor" : "At Speedy's RT",
    in_transit: vo.checkpoints.some((c) => c.stage === "collected") ? "With our driver" : vo.shipment.route === "barge" ? "On the barge" : "On the ferry",
    handed_over: "Handed over", checked_in: "Checked in", removed: "Removed",
  };
  return ["", label[vo.status] + (short && (vo.status === "confirmed" || vo.status === "confirmed_with_changes") ? `, ${short} short` : "")];
};

export default function TeamOrders() {
  const team = useTeam();
  const { tasks, now, orders, vos, props, ctx, propName, vendors } = team;
  const [fl, setFl] = useState<StageKey | "">("");
  const [mapOn, setMapOn] = useState(false);
  const vName = (id: string) => vendors.find((v) => v.id === id)?.name ?? id;

  const rows = orders.map((o) => {
    const ovos = vos.filter((v) => v.orderId === o.id);
    return { o, vos: ovos, stg: stageOf(o, ovos) };
  });
  const live = rows.filter((r) => r.stg !== "done") as { o: Order; vos: VendorOrder[]; stg: StageKey }[];
  const closed = rows.length - live.length;
  const act = tasks.filter((t) => t.kind !== "drops" || dueInfo(t.due, now).st === "late");
  const late = act.filter((t) => dueInfo(t.due, now).st === "late").length;

  const related = (o: Order) => tasks.filter((t) => t.orderIds.includes(o.id));

  function nextOf(o: Order, ovos: VendorOrder[], stg: StageKey): { who: string; what: string; due: Date | null; mine?: boolean } {
    const ts = related(o).filter((t) => t.kind !== "pay" || stg === "settle");
    const timed = ts.filter((t) => t.due).sort((a, b) => a.due!.getTime() - b.due!.getTime());
    const open = ts.filter((t) => !t.due);
    if (open.length && !timed.some((t) => dueInfo(t.due, now).st === "late")) return { who: "Order desk", what: open[0].title, due: null, mine: true };
    if (timed.length) return { who: timed[0].kind === "drops" ? "Vendors" : "Order desk", what: timed[0].title, due: timed[0].due, mine: timed[0].kind !== "drops" };
    const v0 = ovos.find((v) => v.status !== "removed") ?? ovos[0];
    const d = o.requestedDate;
    const isBarge = v0?.shipment.route === "barge";
    switch (stg) {
      case "confirm":
        return { who: "Vendors", what: "Confirm and pack the order", due: tortolaInstant(orderDay(d), plannerSettings.vendorConfirmBy) };
      case "changes":
        return { who: "Chef", what: "Answer the vendor changes", due: tortolaInstant(orderDay(d), plannerSettings.changesAnswerBy) };
      case "pack":
        if (v0?.shipment.route === "vendor_delivers") return { who: "Vendors", what: "Deliver on Virgin Gorda", due: tortolaInstant(d, v0.shipment.dropBy) };
        return { who: "Vendors", what: `Drop at ${isBarge ? "Trellis Bay" : "Speedy's, Road Town"}`, due: tortolaInstant(d, isBarge ? barge.dropBy : speedys.normal.dropBy) };
      case "depart":
        return { who: "Order desk", what: isBarge ? "Barge leaves Trellis Bay" : `Speedy's ${speedys.normal.sails} from Road Town`, due: tortolaInstant(d, isBarge ? barge.departs : speedys.normal.sails) };
      case "arrive":
        return v0?.shipment.route === "speedys_gun_creek"
          ? { who: "Driver", what: "Hand over at Gun Creek", due: tortolaInstant(d, speedys.normal.gunCreek) }
          : { who: propName(o.propertyId).split(" ")[0], what: isBarge ? "Receive the barge at the dock" : "Collect at Speedy's, Spanish Town", due: tortolaInstant(d, speedys.normal.spanishTown) };
      case "checkin":
        return { who: "Kitchen", what: "Check in the delivery", due: null };
      case "settle": {
        const p = props.find((x) => x.id === o.propertyId);
        return { who: "Approver", what: "Approve the statement", due: p ? tortolaInstant(payDateFor(p, d.slice(0, 7)), "12:00") : null };
      }
    }
  }

  function facts(o: Order, ovos: VendorOrder[], stg: StageKey): [string, string][] {
    const live = ovos.filter((v) => v.status !== "removed");
    const boxes = live.reduce((n, v) => n + (v.boxesPacked ?? v.shipment.estBoxes), 0);
    const v0 = live[0];
    const isBarge = v0?.shipment.route === "barge";
    const d = o.requestedDate;
    switch (stg) {
      case "confirm": {
        const conf = live.filter((v) => v.status !== "sent").length;
        const sh = live.reduce((n, v) => n + v.lines.filter((l) => l.change).length, 0);
        return [["Confirmed", `${conf} of ${live.length} vendor${live.length > 1 ? "s" : ""}`], ["Goods", usd(live.reduce((n, v) => n + finalGoods(v), 0))], ["Changes so far", sh ? String(sh) : "None"]];
      }
      case "changes": {
        const n = live.reduce((s, v) => s + pendingCount(v), 0);
        return [["To answer", `${n} change${n > 1 ? "s" : ""}`], ["Answer by", `${friendlyTime(plannerSettings.changesAnswerBy)} ${formatDay(orderDay(d))}`], ["No answer", ruleName()]];
      }
      case "pack":
        return [["Drop at", isBarge ? "Trellis Bay" : "Speedy's RT"], ["Drop by", isBarge ? barge.dropBy : speedys.normal.dropBy], ["Boxes", live.some((v) => v.boxesPacked == null) ? `About ${boxes} (counted at the drop)` : boxes ? String(boxes) : "Not counted"]];
      case "depart":
        return [["Leaves", isBarge ? `About ${barge.departs}` : speedys.normal.sails], ["Boxes", String(boxes)], ["ETA sent", o.events.some((e) => e.text.startsWith("ETA")) ? "Yes" : "When it leaves"]];
      case "arrive":
        return v0?.shipment.route === "speedys_gun_creek"
          ? [["Gun Creek", speedys.normal.gunCreek], ["Boxes", String(boxes)], ["Waits", `${deliverySettings.gunCreekWaitMinutes} min`]]
          : [["Ready", isBarge ? "Afternoon" : speedys.normal.spanishTown], ["Boxes", String(boxes)], ["Collected by", propName(o.propertyId).split(" ")[0]]];
      case "checkin":
        return [["Arrived", formatDay(d)], ["Reminder", `After ${deliverySettings.checkInReminderHours} h`], ["Accepted by itself", formatDay(addDays(d, 2))]];
      case "settle": {
        const cr = live.flatMap((v) => v.credits.filter((c) => c.status === "requested" || c.status === "disputed"));
        const p = props.find((x) => x.id === o.propertyId);
        return [["Open credits", cr.length ? `${cr.length}, ${usd(cr.reduce((n, c) => n + c.amount, 0))}` : "None"], ["Approve", p ? formatDay(payDateFor(p, d.slice(0, 7))) : ""], ["Vendors paid", "From their bank"]];
      }
    }
  }

  const byS = (k: StageKey) =>
    live
      .filter((x) => x.stg === k)
      .map((x) => ({ ...x, nx: nextOf(x.o, x.vos, k) }))
      .sort((a, b) => (a.nx.due?.getTime() ?? Infinity) - (b.nx.due?.getTime() ?? Infinity));
  const flag = (k: StageKey) => {
    const ts = tasks.filter((t) => KIND_STAGE[t.kind] === k || (!GROUP_KINDS.has(t.kind) && t.orderIds.some((id) => live.find((x) => x.o.id === id)?.stg === k)));
    return ts.some((t) => dueInfo(t.due, now).st === "late") ? "late" : ts.some((t) => !t.due || dueInfo(t.due, now).st === "now") ? "now" : "";
  };

  return (
    <Screen>
      <Title kicker={formatDay(todayISO(now))}>
        {live.length} order{live.length === 1 ? "" : "s"} in progress
      </Title>
      <p className="text-[13.5px] text-mist">
        {act.length} task{act.length === 1 ? "" : "s"} for the team
        {late > 0 && (
          <>
            , <b className="text-coral">{late} late</b>
          </>
        )}
        .{" "}
        <Link href="/team/todo" className="inline-flex min-h-11 items-center font-semibold text-palm underline underline-offset-[3px]">
          See the to-do list
        </Link>
      </p>

      <div className="no-scrollbar -mx-5 mt-4 mb-1.5 flex gap-1.5 overflow-x-auto px-5 pt-0.5 pb-1.5">
        <button onClick={() => setFl("")} className={cx("flex shrink-0 flex-col justify-center rounded-2xl px-[11px] pt-2.5 pb-[9px] text-left", !fl ? "bg-ink text-white" : "bg-white shadow-[inset_0_0_0_1px_var(--color-line)]")}>
          <span className={cx("block text-[11.5px] font-bold", !fl ? "text-[#B8CCC6]" : "text-mist")}>All</span>
          <span className="block font-display text-[26px] leading-[1.05] font-bold">{live.length}</span>
          <span className="block text-[12.5px] leading-[1.2] font-semibold">Stages</span>
        </button>
        {STAGES.map((x, i) => {
          const n = byS(x.k).length;
          const f = flag(x.k);
          const on = fl === x.k;
          return (
            <button
              key={x.k}
              onClick={() => setFl(on ? "" : x.k)}
              className={cx("relative w-[92px] shrink-0 rounded-2xl px-[11px] pt-2.5 pb-[9px] text-left", on ? "bg-ink text-white" : "bg-white shadow-[inset_0_0_0_1px_var(--color-line)]", !n && !f && !on && "opacity-55")}
            >
              <span className={cx("block text-[11.5px] font-bold", on ? "text-[#B8CCC6]" : "text-mist")}>{i + 1}</span>
              <span className="block font-display text-[26px] leading-[1.05] font-bold">{n}</span>
              <span className="block text-[12.5px] leading-[1.2] font-semibold">{x.sh}</span>
              {f && <span className={cx("absolute top-2.5 right-2.5 h-[9px] w-[9px] rounded-full", f === "now" ? "bg-mango" : "bg-coral")} />}
            </button>
          );
        })}
      </div>

      <button onClick={() => setMapOn(!mapOn)} className="flex min-h-14 w-full items-center gap-2.5 border-b border-line px-0.5 py-4 text-left font-semibold">
        <span className="flex-1">{mapOn ? "Hide the map" : "See every order on the map"}</span>
        {mapOn ? <Chevron down /> : <Icon name="map" size={18} className="text-mist" />}
      </button>
      {mapOn && <IslandMap legs={live.flatMap((x) => x.vos.filter((v) => v.status !== "removed" && v.status !== "checked_in").map(mapLeg))} />}

      {STAGES.map((x, i) => {
        if (fl && fl !== x.k) return null;
        const L = byS(x.k);
        const G = tasks.filter((t) => multi(t) && KIND_STAGE[t.kind] === x.k);
        const empty = !L.length && !G.length;
        return (
          <section key={x.k} className="mt-[26px]">
            <div className="flex items-start gap-3">
              <span className={cx("mt-0.5 grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full text-[15px] font-bold", empty ? "bg-line text-mist" : "bg-ink text-white")}>{i + 1}</span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[21px] leading-[1.15] font-bold tracking-[-0.015em]">
                  {x.n}
                  <small className="ml-1.5 font-sans text-[14px] font-semibold tracking-normal text-mist">
                    {L.length} order{L.length === 1 ? "" : "s"}
                  </small>
                </h2>
                <p className="mt-0.5 text-[13.5px] leading-[1.4] text-mist">
                  <b className="font-semibold text-ink">{x.who}</b>, {x.when}
                </p>
              </div>
            </div>
            {!empty && (
              <ul className="mt-2.5 mb-0.5 ml-[46px] flex flex-wrap gap-1.5">
                {x.watch.map((w) => (
                  <li key={w} className="flex items-center gap-[5px] rounded-full bg-palm-soft py-1 pr-2.5 pl-[7px] text-[12.5px] font-semibold text-palm">
                    <Icon name="check" size={13} />
                    {w}
                  </li>
                ))}
              </ul>
            )}
            {empty && <p className="mt-1.5 ml-[46px] text-[14px] text-mist">No orders at this stage.</p>}
            {G.length > 0 && (
              <div className="mt-3">
                <p className="mb-[-4px] ml-0.5 text-[12.5px] font-bold text-mist">For several orders at once</p>
                <ul>
                  {G.map((t) => (
                    <TaskCard key={t.k} t={t} ctx={ctx} />
                  ))}
                </ul>
              </div>
            )}
            {L.length > 0 && (
              <ul>
                {L.map(({ o, vos: ovos, nx }) => {
                  const st = nx.due ? dueInfo(nx.due, now).st : nx.mine ? "now" : "later";
                  const rt = related(o).filter((t) => t.kind !== "drops" || x.k === "pack");
                  const own = rt.filter((t) => !multi(t) && (t.kind !== "pay" || x.k === "settle"));
                  const grp = rt.filter((t) => multi(t) && KIND_STAGE[t.kind] === x.k);
                  const routes = [...new Set(ovos.filter((v) => v.status !== "removed").map((v) => ROUTE_SHORT[v.shipment.route]))];
                  const si = STAGE_INDEX[x.k];
                  return (
                    <li key={o.id} className={cx("my-3 rounded-[22px] bg-white px-4 pt-4 pb-3", st === "late" ? "shadow-[inset_0_0_0_2px_#E9B7A8]" : "shadow-[0_1px_0_rgba(18,52,59,0.04)]")}>
                      <div className="flex items-center gap-2">
                        <span className="text-[12.5px] font-bold text-mist">{o.id}</span>
                        <span className="rounded-full bg-sea px-2 py-0.5 text-[12px] font-semibold text-mist">{props.find((p) => p.id === o.propertyId)?.kind === "restaurant" ? "Restaurant" : "Hotel"}</span>
                        {nx.due && (
                          <span className={cx("ml-auto rounded-full px-[9px] py-[3px] text-[12.5px] font-bold whitespace-nowrap", { late: "bg-coral-soft text-coral", now: "bg-mango-soft text-mango-ink", later: "bg-sea text-mist" }[dueInfo(nx.due, now).st])}>{rel(nx.due, now)}</span>
                        )}
                      </div>
                      <b className="mt-1 block font-display text-[21px] font-bold tracking-[-0.015em]">{propName(o.propertyId)}</b>
                      <div className="mt-2.5 mb-[3px] flex gap-[3px]" aria-label={`Stage ${si + 1} of 7`}>
                        {STAGES.map((_, j) => (
                          <i key={j} className={cx("h-[5px] flex-1 rounded-[3px]", j < si ? "bg-palm" : j === si ? (st === "late" ? "bg-coral" : "bg-mango") : "bg-line")} />
                        ))}
                      </div>
                      <p className="text-[12.5px] text-mist">
                        Stage {si + 1} of 7: <b className="font-semibold text-ink">{x.n}</b>
                      </p>
                      <dl className="mt-3 grid grid-cols-2 border-y border-line">
                        {[
                          ["Placed", `${dshort(todayISO(new Date(o.placedAt)))}, ${friendlyTimeOf(new Date(o.placedAt))}`],
                          ["Delivery", dshort(o.requestedDate)],
                          ["Route", routes.join(" + ")],
                        ].map(([a, b], j) => (
                          <div key={a} className={cx("min-w-0 py-[9px] pr-2.5", j === 1 && "border-l border-line pl-2.5", j === 2 && "col-span-2 border-t border-line")}>
                            <dt className="text-[11.5px] font-semibold text-mist">{a}</dt>
                            <dd className="mt-0.5 text-[13.5px] leading-[1.25] font-semibold">{b}</dd>
                          </div>
                        ))}
                      </dl>
                      {!own.length && (
                        <div className={cx("mt-2.5 flex items-start gap-2.5 rounded-[14px] px-3 py-[11px]", nx.due ? { late: "bg-coral-soft", now: "bg-mango-soft", later: "bg-sea" }[st] : nx.mine ? "bg-mango-soft" : "bg-palm-soft")}>
                          <Icon name={st === "late" ? "alert" : "clock"} size={16} className="mt-px" />
                          <span>
                            <b className="block text-[14.5px] leading-[1.3] font-semibold">
                              {nx.who ? `${nx.who}: ` : ""}
                              {nx.what}
                            </b>
                            <em className={cx("mt-px block text-[13px] not-italic", st === "late" ? "font-semibold text-coral" : "text-mist")}>
                              {nx.due ? `${st === "late" ? "Was due" : "By"} ${dueInfo(nx.due, now).txt.replace(/^(Late, was due|Due) /, "")}, ${rel(nx.due, now)}` : "Open now"}
                            </em>
                          </span>
                        </div>
                      )}
                      <dl className="mt-3 grid grid-cols-3 gap-2">
                        {facts(o, ovos, x.k).map(([a, b]) => (
                          <div key={a} className="min-w-0 rounded-xl bg-sea px-2.5 py-2">
                            <dt className="text-[11.5px] font-semibold text-mist">{a}</dt>
                            <dd className="mt-0.5 text-[13.5px] leading-[1.25] font-semibold">{b}</dd>
                          </div>
                        ))}
                      </dl>
                      {own.length > 0 && (
                        <ul className="mt-1">
                          {own.map((t) => (
                            <TaskCard key={t.k} t={t} ctx={{ ...ctx, inline: true }} />
                          ))}
                        </ul>
                      )}
                      <ul className="mt-2.5">
                        {ovos.map((v) => {
                          const [c, label] = voState(v);
                          return (
                            <li key={v.id} className="flex items-center gap-2.5 border-t border-line py-2 text-[14px]">
                              <span className="min-w-0 flex-1">
                                <b className="font-semibold">{vName(v.vendorId)}</b>
                                <em className="block text-[12.5px] text-mist not-italic">
                                  {v.boxesPacked !== null ? `${v.boxesPacked} box${v.boxesPacked === 1 ? "" : "es"}, ` : ""}
                                  {usd(finalGoods(v))}
                                </em>
                              </span>
                              <span className={cx("rounded-full px-[9px] py-[3px] text-[12px] font-bold whitespace-nowrap", c === "wait" ? "bg-mango-soft text-mango-ink" : c === "bad" ? "bg-coral-soft text-coral" : "bg-palm-soft text-palm")}>{label}</span>
                            </li>
                          );
                        })}
                      </ul>
                      {ovos.some((v) => v.note) && <p className="mt-1.5 text-[13.5px] text-mist">Chef&rsquo;s note: {ovos.find((v) => v.note)?.note}</p>}
                      {grp.length > 0 && (
                        <p className="mt-2.5 flex items-center gap-2 text-[13px] text-mist">
                          <Icon name="list" size={16} />
                          Handled together with other orders, above: {grp.map((t) => t.title.split(":")[0]).join(", ")}
                        </p>
                      )}
                      <div className="mt-1.5">
                        <Link href={`/team/answer/${o.id}`} className="inline-flex min-h-11 items-center font-semibold text-palm underline underline-offset-[3px]">
                          Open order and messages
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
      {closed > 0 && (
        <p className="mt-[22px] text-[13.5px] text-mist">
          {closed} order{closed > 1 ? "s" : ""} closed: checked in, credits settled and paid.
        </p>
      )}
    </Screen>
  );
}
