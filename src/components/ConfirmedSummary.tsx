import { changeCount, confirmedGoods, describeChange } from "@/domain/confirm";
import { formatDay, formatTimestamp } from "@/domain/dates";
import { usd } from "@/domain/money";
import type { VendorOrder } from "@/domain/types";
import { Card, Row } from "./ui";

/** What the vendor confirmed — shown to the vendor after confirming, and to the team. */
export function ConfirmedSummary({ vo }: { vo: VendorOrder }) {
  const n = changeCount(vo);
  return (
    <Card>
      <p className="font-display text-xl font-bold">{n ? `Confirmed with ${n} change${n === 1 ? "" : "s"}` : "Confirmed as ordered"}</p>
      <p className="text-sm text-ink/60">
        {vo.confirmedBy} · {vo.confirmedAt && formatTimestamp(vo.confirmedAt)}
      </p>
      <ul className="mt-2 divide-y divide-line text-[15px]">
        {vo.lines.map((l) => (
          <li key={l.id} className="py-1.5">
            {l.change ? (
              <span className="font-semibold text-coral">{describeChange(l)}</span>
            ) : (
              <span>
                {l.qtyConfirmed} {l.unit} · {l.name}
              </span>
            )}
          </li>
        ))}
        {vo.newDayOffer && <li className="py-1.5 font-semibold text-coral">Offers {formatDay(vo.newDayOffer)} instead of {formatDay(vo.shipment.deliveryDate)}</li>}
      </ul>
      <Row label="Boxes packed" value={`${vo.boxesPacked}${vo.heavyBoxesPacked ? ` (${vo.heavyBoxesPacked} heavy)` : ""}`} />
      <Row strong label="Confirmed value" value={usd(confirmedGoods(vo))} />
      {vo.vendorNote && <p className="mt-1 rounded-lg bg-sand/60 px-3 py-2 text-sm">Note: {vo.vendorNote}</p>}
    </Card>
  );
}
