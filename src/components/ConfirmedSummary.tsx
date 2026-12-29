import { describeAnswer, describeDayAnswer, finalGoods, lineToSend, pendingCount, ruleName } from "@/domain/answers";
import { qtyUnit } from "@/domain/words";
import { changeCount, describeChange } from "@/domain/confirm";
import { formatDay, formatTimestamp, friendlyTime } from "@/domain/dates";
import { usd } from "@/domain/money";
import { plannerSettings } from "@/domain/settings";
import type { VendorOrder } from "@/domain/types";
import { Card, Row, cx } from "./ui";

/** What the vendor confirmed and the kitchen's answers — the final list of what to send. */
export function ConfirmedSummary({ vo }: { vo: VendorOrder }) {
  const n = changeCount(vo);
  const pending = pendingCount(vo);
  return (
    <Card>
      <p className="font-display text-xl font-bold">{n ? `Confirmed with ${n} change${n === 1 ? "" : "s"}` : "Confirmed as ordered"}</p>
      <p className="text-sm text-mist">
        {vo.confirmedBy} · {vo.confirmedAt && formatTimestamp(vo.confirmedAt)}
      </p>
      {n > 0 && (
        <p className={cx("mt-2 rounded-lg px-3 py-2 text-sm font-semibold", pending ? "bg-mango/15 text-mango-ink" : "bg-palm-soft text-palm")}>
          {pending
            ? `Waiting for the kitchen to answer ${pending} change${pending === 1 ? "" : "s"} (by ${friendlyTime(plannerSettings.changesAnswerBy)}, then the ${ruleName()})`
            : "The kitchen has answered every change. Pack what's below."}
        </p>
      )}

      <h3 className="mt-3 text-sm font-bold text-mist">What to send</h3>
      <ul className="divide-y divide-line text-[15px]">
        {vo.lines.map((l) => {
          const s = lineToSend(l);
          return (
            <li key={l.id} className="py-1.5">
              <span className={cx(s.qty === 0 && "text-mist line-through")}>
                {qtyUnit(s.qty, s.unit)} · {s.name}
              </span>
              {l.addedFor && <span className="ml-1 text-xs text-mango">added by the kitchen</span>}
              {l.change && <p className="text-sm text-coral">{describeChange(l)}</p>}
              {l.answer && <p className="text-sm font-semibold text-palm">✓ {describeAnswer(l)}</p>}
            </li>
          );
        })}
        {vo.newDayOffer && (
          <li className="py-1.5 text-sm">
            <span className="text-coral">Offered {formatDay(vo.newDayOffer)} instead of {formatDay(vo.newDayAnswer?.from ?? vo.shipment.deliveryDate)}</span>
            {vo.newDayAnswer && <p className="font-semibold text-palm">✓ {describeDayAnswer(vo)}</p>}
          </li>
        )}
      </ul>
      <Row label="Boxes packed" value={vo.boxesPacked == null ? `Counted at the drop (estimate ${vo.shipment.estBoxes})` : `${vo.boxesPacked}${vo.heavyBoxesPacked ? ` (${vo.heavyBoxesPacked} heavy)` : ""}`} />
      <Row strong label="Value to send" value={usd(finalGoods(vo))} />
      {vo.vendorNote && <p className="mt-1 rounded-lg bg-sand/60 px-3 py-2 text-sm">Your note: {vo.vendorNote}</p>}
    </Card>
  );
}
