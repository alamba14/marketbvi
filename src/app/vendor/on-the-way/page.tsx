"use client";
// Vendor On the way (design B): every confirmed order on the map until it's checked in.
import Link from "next/link";
import { IslandMap, mapLeg } from "@/components/IslandMap";
import { legWords } from "@/components/orderText";
import { Chevron, Pill, Screen, Title, cx } from "@/components/ui";
import { dayChip } from "@/domain/dates";
import { chain } from "@/domain/delivery";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { useCan } from "@/state/useCan";
import { nextStage } from "@/domain/delivery";
import { poNumber } from "@/domain/po";

const dotTone = (s: string) => (s === "confirmed" || s === "confirmed_with_changes" ? "bg-[#9DB8B1]" : s === "dropped" || s === "in_transit" ? "bg-mango" : "bg-palm");

export default function OnTheWay() {
  const office = useCan("vendorOffice");
  const vendorId = useSession((s) => s.session!.vendorId!);
  const { data: queue = [], loading } = useRepo((r) => r.listVendorOrders(vendorId), [vendorId]);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);

  const live = queue.filter((v) => v.status !== "sent" && v.status !== "removed" && v.status !== "checked_in" && nextStage(v) !== "dropped").sort((a, b) => a.shipment.deliveryDate.localeCompare(b.shipment.deliveryDate));
  const done = queue
    .filter((v) => v.status === "checked_in")
    .sort((a, b) => (b.checkIn?.at ?? "").localeCompare(a.checkIn?.at ?? ""))
    .slice(0, 5);
  const pname = (id: string) => (props.find((p) => p.id === id)?.name ?? "").replace("Rosewood ", "");

  const row = (vo: (typeof queue)[number]) => {
    const c = dayChip(vo.shipment.deliveryDate);
    const off = chain(vo).some((s) => s.ok === false);
    const credits = vo.credits.filter((x) => x.status === "requested").length;
    return (
      <li key={vo.id} className="border-b border-line last:border-b-0">
        <Link href={`/vendor/orders/${vo.id}`} className="flex min-h-16 w-full items-center gap-3 py-[15px] pr-3.5 pl-4">
          <span className="w-[86px] shrink-0">
            <b className="block font-display text-[16px] leading-[1.2] font-bold">{c.top}</b>
            <small className="block text-[13px] text-mist">{c.bottom}</small>
          </span>
          <span className="min-w-0 flex-1">
            <b className="block leading-[1.3] font-semibold">{pname(vo.propertyId)}</b>
            <span className="block text-[13.5px] text-mist">PO {poNumber(vo)}</span>
            <span className="block text-[13.5px] text-mist">{nextStage(vo) === "dropped" ? "Packed, not dropped yet" : legWords(vo)}</span>
            {(off || credits > 0) && (
              <span className="mt-1 flex gap-1.5">
                {off && <Pill tone="coral">Count off — the order desk will call you</Pill>}
                {credits > 0 && office && <Pill tone="mango">{credits} credit{credits > 1 ? "s" : ""} to answer</Pill>}
              </span>
            )}
          </span>
          <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", dotTone(vo.status))} />
          <Chevron />
        </Link>
      </li>
    );
  };

  return (
    <Screen>
      <Title kicker={vendors.find((v) => v.id === vendorId)?.name}>{live.length ? `${live.length} order${live.length > 1 ? "s" : ""} on the way` : "Nothing on the way"}</Title>
      <IslandMap legs={live.map(mapLeg)} note={live.length ? `${live.length} on the way` : "Dropped orders appear here"} />
      {live.length > 0 ? (
        <ul className="rounded-card bg-white">{live.map(row)}</ul>
      ) : (
        !loading && <p className="py-6 text-mist">Once you drop an order, you can follow it here all the way to the hotel or restaurant.</p>
      )}
      {done.length > 0 && (
        <>
          <h3 className="mt-6 mb-2.5 font-sans text-[15px] font-semibold tracking-normal text-mist">Checked in</h3>
          <ul className="rounded-card bg-white">{done.map(row)}</ul>
        </>
      )}
      <p className="mt-3 text-[13.5px] text-mist">Each order stays on the map until it&rsquo;s checked in at the hotel or restaurant.</p>
    </Screen>
  );
}
