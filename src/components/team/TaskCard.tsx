"use client";
// Design B task card: priority, due pill, title, time limit box, one main action,
// and "Not working? Steps to fix it". Every action is logged in the order's messages.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { getRepo, type Actor } from "@/data/repo";
import type { Move } from "@/domain/reroute";
import type { Vendor, VendorOrder } from "@/domain/types";
import { CountTask } from "../CountTask";
import { Icon } from "../Icon";
import { cx } from "../ui";
import { friendlyTime } from "@/domain/dates";
import { speedys, plannerSettings } from "@/domain/settings";
import { dueInfo, friendlyTimeOf, play, PRI, PRIN, priOf, type FixAction, type Kind, type Priority, type Task } from "./tasks";
import { ruleName } from "@/domain/answers";

const priTone = { 1: "bg-coral text-white", 2: "bg-mango-soft text-mango-ink", 3: "bg-sea text-mist" } as const;
const dueTone = { late: "bg-coral-soft text-coral", now: "bg-mango-soft text-mango-ink", later: "bg-sea text-mist" } as const;
// A straight stripe on the left (an inset shadow bends round the corner and looked like a glitch); "later": none.
const barTone = {
  late: "relative before:absolute before:inset-y-3 before:left-0 before:w-1 before:rounded-r-full before:bg-coral",
  now: "relative before:absolute before:inset-y-3 before:left-0 before:w-1 before:rounded-r-full before:bg-mango",
  later: "",
} as const;

const btn = "inline-flex min-h-11 items-center justify-center rounded-xl px-3.5 text-[14.5px] font-semibold whitespace-nowrap";
const main = cx(btn, "bg-palm text-white");
const ghost = cx(btn, "text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]");

export function PriChip({ kind, pri }: { kind: Kind; pri?: Priority }) {
  const n = pri ?? PRI[kind];
  return <span className={cx("rounded-full px-[9px] py-[3px] text-[12px] font-bold whitespace-nowrap", priTone[n])}>{PRIN[n]}</span>;
}

export function LimitBox({ kind, late, sailing }: { kind: Kind; late?: boolean; sailing?: { sails: string; from: string; dropBy?: string } }) {
  const base = play(kind);
  // A shipment moved to another sailing: say that sailing (and its drop time), not the usual 10:40.
  const p =
    kind === "ferry" && sailing
      ? { ...base, limit: `Sails ${friendlyTime(sailing.sails)} from ${sailing.from}` }
      : kind === "drops" && sailing?.dropBy
        ? { ...base, limit: `Drop at Speedy's, ${sailing.from} by ${friendlyTime(sailing.dropBy)} for the ${friendlyTime(sailing.sails)} sailing` }
        : base;
  return (
    <p className={cx("mt-2.5 flex items-start gap-2 rounded-[10px] px-[11px] py-[9px] text-[13.5px] leading-[1.4]", late ? "bg-coral-soft" : "bg-sea")}>
      <Icon name="clock" size={16} className="mt-px" />
      <span>
        <b className="block font-semibold">{p.limit}</b>
        <em className="block text-mist not-italic">If missed: {p.miss}</em>
      </span>
    </p>
  );
}

export function FixSteps({ kind, run, phone, barge }: { kind: Kind; run?: (f: FixAction) => void; phone?: string; barge?: boolean }) {
  const base = play(kind);
  // A late barge drop can't take a Speedy's Road Town sailing: offer the barge's own fixes.
  const p =
    kind === "drops" && barge
      ? { ...base, steps: base.steps.map((s) => (s.f === "viaRt2" ? { ...s, txt: "Barge missed: send the boxes on Speedy's from Trellis Bay instead. The property gets the new time.", b: "Send on Speedy's instead", f: "bargeToSp" as FixAction } : s)) }
      : base;
  return (
    <ol className="mt-2 border-t border-line">
      {p.steps.map((s, i) => (
        <li key={i} className="grid grid-cols-[26px_1fr] gap-x-2.5 gap-y-0.5 border-b border-line py-2.5 text-[14px] leading-[1.4]">
          <span className="row-span-3 grid h-6 w-6 place-items-center rounded-full bg-ink text-[12.5px] font-bold text-white">{i + 1}</span>
          <span className="text-[12.5px] font-bold text-coral">{s.w}</span>
          <span>{s.txt}</span>
          {run && (s.b || (s.call && phone)) && (
            <span className="mt-1.5 flex flex-wrap gap-2">
              {s.b && s.f && (
                <button className={i ? ghost : main} onClick={() => run(s.f!)}>
                  {s.b}
                </button>
              )}
              {s.call && phone && (
                <a className={ghost} href={`tel:${phone.replace(/\s/g, "")}`}>
                  Call {phone}
                </a>
              )}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

export interface TaskCtx {
  actor: Actor;
  now: Date;
  vendors: Vendor[];
  propName: (id: string) => string;
  /** Inside an order card: no border bar, smaller title, no sub line. */
  inline?: boolean;
}

/** One task. In the To do list it's a one-line row (what, for whom, when) that opens on tap to show the
 *  details and the actions; inside an order card (`ctx.inline`) it's always open. */
export function TaskCard({ t, first, ctx, expanded = true, onToggle }: { t: Task; first?: boolean; ctx: TaskCtx; expanded?: boolean; onToggle?: () => void }) {
  const [open, setOpen] = useState(false);
  const [fix, setFix] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgBad, setMsgBad] = useState(false);
  const d = dueInfo(t.due, ctx.now);
  const vName = (id: string) => ctx.vendors.find((v) => v.id === id)?.name ?? id;
  const phoneOf = (id?: string) => (id ? ctx.vendors.find((v) => v.id === id)?.phone : undefined);
  const repo = getRepo();
  const router = useRouter();

  async function act(f: () => Promise<unknown>, ok: string) {
    setMsg(null);
    try {
      await f();
      setMsgBad(false);
      setMsg(ok);
    } catch (e) {
      setMsgBad(true);
      setMsg(e instanceof Error ? e.message : "Something went wrong");
    }
  }
  const each = (text: (vo: VendorOrder) => string, ok: string) => act(() => Promise.all([...new Map(t.vos.map((v) => [v.orderId, v])).values()].map((v) => repo.logOrderEvent(v.orderId, text(v), ctx.actor))), ok);
  const toOrders = (text: string, ok: string) => act(() => Promise.all(t.orderIds.slice(-1).map((id) => repo.logOrderEvent(id, text, ctx.actor))), ok);

  /** Moves apply to the shipments still on the ground (for drops: the vendors who haven't dropped yet). */
  const movable = () => t.vos.filter((v) => !v.checkpoints.some((c) => c.stage === "departed") && (t.kind !== "drops" || !v.checkpoints.some((c) => c.stage === "dropped")));
  const moveAll = (move: Move, ok: string) =>
    act(async () => {
      const vs = movable();
      if (!vs.length) throw new Error("Nothing left to move here");
      for (const v of vs) await repo.moveShipment(v.id, move, ctx.actor);
    }, ok);

  function run(f: FixAction) {
    const vo = t.vos[0];
    switch (f) {
      case "nextDay":
        return moveAll({ kind: "next_day" }, "Moved to the next day. The chef has the new day");
      case "viaRt2":
        return moveAll({ kind: "sailing", to: "backupRoadTown" }, "Moved to the 1:30 sailing. Each property has the new time");
      case "viaTb":
        return moveAll({ kind: "sailing", to: "backupTrellisBay" }, "Switched to Speedy's 1:00 from Trellis Bay. Each property has the new time");
      case "bargeToSp":
        return moveAll({ kind: "barge_to_speedys" }, "Switched to Speedy's. The property has the new time");
      case "confirmByPhone":
        if (vo) router.push(`/team/confirm/${vo.id}`);
        return;
      case "answerWithChef":
        router.push(`/team/answer/${t.orderIds[0]}`);
        return;
      case "riskChef":
        return each((v) => `${vName(v.vendorId)} hasn't confirmed yet. These items may not come. We'll update you by ${friendlyTime(plannerSettings.chefCallAt)}.`, "The chef knows the items are at risk");
      case "remindChef":
        return act(() => repo.remindBuyer(t.orderIds[0], ctx.actor), "Reminder sent to the chef");
      case "rule":
        return act(() => repo.applyNineThirtyRule(t.orderIds[0], ctx.actor), "Rule applied. Vendors know what to pack");
      case "backupTaxi":
        return each(() => "Backup taxi sent to Spanish Town for your boxes. Times unchanged so far.", "Backup taxi on its way");
      case "noBoat":
        return act(() => repo.reportNoBoat(t.propertyId!, t.deliveryDate ?? vo.shipment.deliveryDate, ctx.actor), "Property called. Boxes stay in the cooler");
      case "newTime": {
        const at = new Date(Math.max(ctx.now.getTime(), t.due?.getTime() ?? 0) + 3600_000);
        return each(() => `No boat at Gun Creek. New hand-over time: ${friendlyTimeOf(at)}. Boxes are in the van cooler with fresh ice.`, "New time sent to the property");
      }
      case "leaveSp":
        return each(() => "Your boxes are at Speedy's, Spanish Town for you to collect. Chilled and frozen are in a cooler with ice.", "The chef knows where to collect");
      case "recount":
        return each(() => "Recount asked for. Please count the boxes again and reply with the number.", "Recount asked for");
      case "missingChef":
        return each((v) => `A ${vName(v.vendorId)} box is missing. We're tracing it and you won't pay for anything that doesn't arrive.`, "The chef knows. Trace it and ask for a credit");
      case "sorted":
        return t.problem && act(() => repo.sortProblem(t.problem!.id, "Sorted out by the order desk", ctx.actor), "Sorted out");
      case "remindKitchen":
        return each((v) => `Reminder: please check in ${vName(v.vendorId)}'s delivery.`, "Reminder sent to the kitchen");
      case "remindCredit":
        return each((v) => `Reminder to ${vName(v.vendorId)} about a credit of $${t.credit?.amount.toFixed(2)}.`, "Reminder sent");
      case "creditOk":
        return t.credit && act(() => repo.decideCredit(t.credit!.vo.id, t.credit!.id, "approved", { ...ctx.actor, onBehalfOf: vName(t.credit!.vo.vendorId) }), "Credit approved for the vendor");
      case "remindPay":
        return t.pay && toOrders(`Reminder to ${t.pay.property.approver} and ${t.pay.property.backupApprover}: please approve the statement.`, "Reminder sent to the approver");
      case "payLate":
        return t.pay && toOrders("Not approved by noon: the vendors have been told payment moves to the next run.", "Vendors told");
    }
  }

  let actions: ReactNode = null;
  let body: ReactNode = null;
  const vendorRows = (call: boolean) => (
    <ul className="mt-2.5">
      {t.vos.map((v) => (
        <li key={v.id} className="flex items-center gap-2.5 border-t border-line py-2">
          <span className="min-w-0 flex-1">
            <b className="block text-[14.5px] font-semibold">{vName(v.vendorId)}</b>
            <em className="block text-[13px] text-mist not-italic">
              {ctx.propName(v.propertyId)}, {v.orderId}
              {v.boxesPacked !== null ? `, packed ${v.boxesPacked}` : ""}
            </em>
          </span>
          {call && phoneOf(v.vendorId) && (
            <a className={ghost} href={`tel:${phoneOf(v.vendorId)!.replace(/\s/g, "")}`}>
              Call
            </a>
          )}
        </li>
      ))}
    </ul>
  );
  const lastCount = (v: VendorOrder) => [...v.checkpoints].reverse()[0]?.count ?? v.boxesPacked ?? 0;

  switch (t.kind) {
    case "confirm":
      actions = (
        <>
          <Link className={main} href={`/team/confirm/${t.vos[0].id}`}>
            Confirmed by phone
          </Link>
          <button className={ghost} onClick={() => act(() => Promise.all(t.vos.map((v) => repo.remindVendor(v.id, ctx.actor))), "Reminder sent")}>
            Send reminder
          </button>
          {phoneOf(t.vendorId) && (
            <a className={ghost} href={`tel:${phoneOf(t.vendorId)!.replace(/\s/g, "")}`}>
              Call {phoneOf(t.vendorId)}
            </a>
          )}
        </>
      );
      break;
    case "answer":
      body = <p className="mt-2 text-[13.5px] text-mist">The rule: send what&rsquo;s available, decline swaps and price rises, accept a new day.</p>;
      actions = (
        <>
          <Link className={main} href={`/team/answer/${t.orderIds[0]}`}>
            Answer with the chef
          </Link>
          <button className={ghost} onClick={() => run("rule")}>
            Apply the {ruleName()}
          </button>
        </>
      );
      break;
    case "drops":
      body = vendorRows(true);
      break;
    case "ferry":
    case "barge":
    case "collect":
    case "handover": {
      const verb = { ferry: "Ferry left: save counts and send ETAs", barge: "Barge left: save count and send ETA", collect: "Collected: save counts", handover: "Handed over: save" }[t.kind];
      const label = { ferry: "Ferry left", barge: "Barge left", collect: "Collected", handover: "Hand over" }[t.kind];
      const lab = { ferry: "Count each drop against Speedy's receipt", barge: "Count what was loaded", collect: "Count the boxes off the ferry", handover: "Count the boxes you hand over" }[t.kind];
      if (open) {
        body = (
          <>
            <p className="mt-2 text-[13.5px] text-mist">{lab}. Numbers start at the last count.</p>
            <CountTask
              bare
              heading=""
              when=""
              items={t.vos.map((v) => ({ vo: v, title: vName(v.vendorId), subtitle: `${ctx.propName(v.propertyId)}, ${v.orderId}`, start: lastCount(v) }))}
              stage={t.kind === "collect" ? "collected" : t.kind === "handover" ? "handed_over" : "departed"}
              actor={ctx.actor}
              button={verb}
              needReceiver={t.kind === "handover"}
              needPhoto={t.kind === "handover"}
              receiverPlaceholder="Handed to (captain or crew)"
              onSaved={() => setOpen(false)}
            />
          </>
        );
        actions = (
          <button className={ghost} onClick={() => setOpen(false)}>
            Cancel
          </button>
        );
      } else {
        body = vendorRows(false);
        actions = (
          <>
            <button className={main} onClick={() => setOpen(true)}>
              {label}
            </button>
            {t.kind === "handover" && (
              <button className={ghost} onClick={() => run("noBoat")}>
                No boat yet
              </button>
            )}
          </>
        );
      }
      break;
    }
    case "count":
    case "noboat":
      actions = (
        <>
          <button className={main} onClick={() => run("sorted")}>
            Sorted out
          </button>
          {phoneOf(t.vendorId) && (
            <a className={ghost} href={`tel:${phoneOf(t.vendorId)!.replace(/\s/g, "")}`}>
              Call
            </a>
          )}
          <Link className={ghost} href="/team/problems">
            Open in Problems
          </Link>
        </>
      );
      break;
    case "checkin":
      actions = (
        <>
          <button className={main} onClick={() => run("remindKitchen")}>
            Remind the kitchen
          </button>
          <Link className={ghost} href={`/team/answer/${t.orderIds[0]}`}>
            Open order
          </Link>
        </>
      );
      break;
    case "credit":
      actions = (
        <>
          <button className={main} onClick={() => run("remindCredit")}>
            Remind {vName(t.vendorId!)}
          </button>
          <button className={ghost} onClick={() => run("creditOk")}>
            Approved by phone
          </button>
        </>
      );
      break;
    case "decide":
      actions = (
        <>
          <button className={main} onClick={() => act(() => repo.decideCredit(t.credit!.vo.id, t.credit!.id, "approved", ctx.actor), "Credit approved")}>
            Approve credit
          </button>
          <button className={ghost} onClick={() => act(() => repo.decideCredit(t.credit!.vo.id, t.credit!.id, "rejected", ctx.actor), "No credit. Vendor paid in full")}>
            No credit
          </button>
        </>
      );
      break;
    case "card":
      actions = (
        <button
          className={main}
          onClick={async () => {
            setMsg(null);
            try {
              const c = await repo.retryCharge(t.charge!.id, ctx.actor);
              setMsgBad(c.status !== "charged");
              setMsg(c.status === "charged" ? "Charge went through ✓" : "Still declined: call the kitchen about their card");
            } catch (e) {
              setMsgBad(true);
              setMsg(e instanceof Error ? e.message : "Something went wrong");
            }
          }}
        >
          Retry the charge
        </button>
      );
      break;
    case "pay":
      actions = t.noBank ? (
        <Link className={main} href="/team/setup">
          Add {t.noBank.name}&rsquo;s bank
        </Link>
      ) : (
        <>
          <button className={main} onClick={() => run("remindPay")}>
            Remind approver
          </button>
          <Link className={ghost} href="/team/pay">
            See pay day
          </Link>
        </>
      );
      break;
  }

  const details = (
    <>
      <LimitBox kind={t.kind} late={d.st === "late"} sailing={
          (t.kind === "ferry" || (t.kind === "drops" && t.vos[0]?.shipment.sailing !== speedys.normal.sails)) && t.vos[0]?.shipment.sailing
            ? { sails: t.vos[0].shipment.sailing, from: t.vos[0].shipment.dropPoint === "trellis_bay_barge" ? "Trellis Bay" : "Road Town", dropBy: t.vos[0].shipment.dropBy }
            : undefined
        } />
      {body}
      {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
      {msg && <p className={cx("mt-2 text-[14px] font-semibold", msgBad ? "text-coral" : "text-palm")}>{msg}</p>}
      <button onClick={() => setFix(!fix)} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-coral">
        <Icon name={fix ? "down" : "alert"} size={16} />
        {fix ? "Hide the fix steps" : "Not working? Steps to fix it"}
      </button>
      {fix && <FixSteps kind={t.kind} run={run} phone={phoneOf(t.vendorId ?? t.vos[0]?.vendorId)} barge={t.vos.length > 0 && t.vos.every((v) => v.shipment.route === "barge")} />}
    </>
  );

  // To do list: a short row; tap to open the details and actions.
  if (onToggle && !ctx.inline)
    return (
      <li className={cx("my-2 overflow-hidden rounded-card bg-white", first && expanded ? "shadow-[inset_0_0_0_2px_var(--color-ink)]" : barTone[d.st])}>
        <button onClick={onToggle} aria-expanded={expanded} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left">
          <span className="min-w-0 flex-1">
            {first && <span className="mb-0.5 block text-[12.5px] font-bold text-ink">Do next</span>}
            <b className="line-clamp-2 block text-[16px] leading-[1.3]">{t.title}</b>
            <span className="mt-1 flex min-w-0 items-center gap-2">
              <span className={cx("shrink-0 rounded-full px-[9px] py-[2px] text-[12.5px] font-bold whitespace-nowrap", dueTone[d.st])}>{d.txt}</span>
              <span className="truncate text-[13.5px] text-mist">{t.sub}</span>
            </span>
          </span>
          <Icon name="down" size={16} className={cx("shrink-0 text-mist transition-transform", expanded && "rotate-180")} />
        </button>
        {expanded && <div className="border-t border-line px-4 pt-1 pb-3">{details}</div>}
      </li>
    );

  return (
    <li
      className={cx(
        ctx.inline ? "mt-2 border-t border-dashed border-line pt-3 pb-0.5" : "my-2.5 rounded-card bg-white px-4 py-3.5",
        !ctx.inline && (first ? "shadow-[inset_0_0_0_2px_var(--color-ink)]" : barTone[d.st]),
      )}
    >
      <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <PriChip kind={t.kind} pri={priOf(t, ctx.now)} />
        <span className={cx("rounded-full px-[9px] py-[3px] text-[12.5px] font-bold whitespace-nowrap", dueTone[d.st])}>{d.txt}</span>
        {first && <span className="ml-auto text-[12.5px] font-bold">Do next</span>}
      </div>
      <b className={cx("block leading-[1.3]", ctx.inline ? "text-[15px]" : "text-[16.5px]")}>{t.title}</b>
      {!ctx.inline && <span className="mt-0.5 block text-[14px] text-mist">{t.sub}</span>}
      {details}
    </li>
  );
}
