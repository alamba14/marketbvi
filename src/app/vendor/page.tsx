"use client";
import { dropPlace as domainDropPlace } from "@/domain/delivery";
import { TourLink } from "@/components/TourLink";
import { poNumber } from "@/domain/po";
import { ContactUs } from "@/components/ContactUs";
// Vendor Today (design B): "N things to do" — confirm by 1 pm the weekday before, then pack and drop off.
import { qtyUnit } from "@/domain/words";
import Link from "next/link";
import { ProductIcon } from "@/components/ProductIcon";
import { DropOff } from "@/components/vendor/DropOff";
import { Chevron, Empty, Pill, Screen, SectionLabel, Title, cx } from "@/components/ui";
import { finalGoods, pendingCount } from "@/domain/answers";
import { countdown, orderDay, formatDay, formatTime, friendlyTime, todayISO } from "@/domain/dates";
import { creditAnswerBy, nextStage } from "@/domain/delivery";
import { usd } from "@/domain/money";
import { plannerSettings } from "@/domain/settings";
import type { VendorOrder } from "@/domain/types";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { useCan } from "@/state/useCan";

// Where this vendor takes the boxes: Speedy's, the barge dock, or (vendors that deliver on Virgin Gorda) Gun Creek / the door.
const dropPlace = (vo: VendorOrder) =>
  vo.shipment.route === "vendor_delivers" ? domainDropPlace(vo).replace(/^the /, "The ") : vo.shipment.route === "barge" ? "Trellis Bay dock" : "Speedy's cargo, Road Town";

export default function VendorToday() {
  const session = useSession((s) => s.session)!;
  const vendorId = session.vendorId!;
  const now = useNow();
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: products = [] } = useRepo((r) => r.listProducts(""), []);
  const { data: queue = [], loading } = useRepo((r) => r.listVendorOrders(vendorId), [vendorId]);

  const vendor = vendors.find((v) => v.id === vendorId);
  const who = (vo: VendorOrder) => (props.find((p) => p.id === vo.propertyId)?.name ?? "").replace("Rosewood ", "");
  const byDate = (a: VendorOrder, b: VendorOrder) => a.shipment.deliveryDate.localeCompare(b.shipment.deliveryDate);
  // A change to a confirmed order waiting for the second sign-off (two-sign-off vendors) is to confirm again.
  const conf = queue.filter((v) => v.status === "sent" || (!!v.confirmDraft && v.status !== "removed")).sort(byDate);
  const waiting = queue.filter((v) => !v.confirmDraft && (v.status === "confirmed" || v.status === "confirmed_with_changes") && pendingCount(v) > 0).sort(byDate);
  const drop = queue.filter((v) => !v.confirmDraft && (v.status === "confirmed" || v.status === "confirmed_with_changes") && pendingCount(v) === 0 && nextStage(v) === "dropped").sort(byDate);
  const moving = queue.filter((v) => ["dropped", "in_transit", "handed_over"].includes(v.status));
  const office = useCan("vendorOffice");
  // Credits the office still has to answer (within 48 h) count as things to do.
  const credits = queue.reduce((n, v) => n + v.credits.filter((c) => c.status === "requested" && now.getTime() <= Date.parse(creditAnswerBy(c))).length, 0);
  const todo = conf.length + drop.length + (office ? credits : 0);
  const actor = { who: session.userName };

  return (
    <Screen>
      <Title kicker={vendor?.name}>{todo ? `${todo} thing${todo > 1 ? "s" : ""} to do` : "All done"}</Title>

      {conf.length > 0 && (
        <>
          <SectionLabel>
            Pack and confirm by {formatTime(new Date([...conf].sort((a, b) => a.confirmBy.localeCompare(b.confirmBy))[0].confirmBy))}{" "}
            {formatDay(todayISO(new Date([...conf].sort((a, b) => a.confirmBy.localeCompare(b.confirmBy))[0].confirmBy)))}
          </SectionLabel>
          {conf.map((vo) => {
            const late = now > new Date(vo.confirmBy);
            return (
              <section key={vo.id} className={cx("my-2.5 rounded-card bg-white p-4", late && "shadow-[inset_4px_0_0_var(--color-coral)]")}>
                <div className="flex justify-between gap-2.5">
                  <b className="text-[17px]">{who(vo)}</b>
                  <span className="text-mist">PO {poNumber(vo)}</span>
                </div>
                <p className="mt-0.5 text-[14.5px] text-mist">
                  For {formatDay(vo.shipment.deliveryDate)}, dropped at {dropPlace(vo)}
                </p>
                <div className="mt-3.5 flex justify-between">
                  <b>What to pack</b>
                  <span className={cx("text-[14px]", late ? "font-semibold text-coral" : "text-mist")}>{late ? "Late" : countdown(new Date(vo.confirmBy), now)}</span>
                </div>
                <ul className="mt-1.5">
                  {vo.lines.slice(0, 4).map((l) => {
                    const p = products.find((x) => x.id === l.productId);
                    return (
                      <li key={l.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-b-0">
                        <ProductIcon category={p?.category ?? "dry"} name={l.name} size={38} product={p} />
                        <span className="min-w-0 flex-1">
                          <b className="block leading-snug font-semibold">{l.name}</b>
                          <span className="text-[13.5px] text-mist">
                            {l.pack}, {qtyUnit(l.qtyOrdered, l.unit)} ordered, {usd(l.price)}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                  {vo.lines.length > 4 && <li className="py-2 text-[14px] text-mist">and {vo.lines.length - 4} more</li>}
                </ul>
                {vo.note && <p className="my-2 rounded-xl bg-mango-soft px-3 py-2.5 text-[14px]">{vo.note}</p>}
                {vo.confirmDraft && (
                  <p className="my-2 rounded-xl bg-mango-soft px-3 py-2.5 text-[14px]">
                    <b>{vo.confirmDraft.by === session?.userName ? "You" : vo.confirmDraft.by} confirmed it.</b>{" "}
                    {vo.confirmDraft.by === session?.userName ? "Waiting for a second person to approve." : "Needs your approval."}
                  </p>
                )}
                <Link href={`/vendor/orders/${vo.id}`} className="mt-3 flex min-h-12 w-full items-center justify-center rounded-2xl bg-palm font-semibold text-white">
                  {!vo.confirmDraft ? "Pack and confirm" : vo.confirmDraft.by !== session?.userName ? "Check and approve" : "See your confirmation"}, {usd(finalGoods(vo))}
                </Link>
              </section>
            );
          })}
        </>
      )}

      {waiting.length > 0 && (
        <>
          <SectionLabel>Waiting for the kitchen</SectionLabel>
          {waiting.map((vo) => (
            <Link key={vo.id} href={`/vendor/orders/${vo.id}`} className="my-2.5 block rounded-card bg-white p-4">
              <div className="flex justify-between gap-2.5">
                <b className="text-[17px]">{who(vo)}</b>
                <Pill tone="mango">{pendingCount(vo)} change{pendingCount(vo) > 1 ? "s" : ""} waiting</Pill>
              </div>
              <p className="mt-0.5 text-[14.5px] text-mist">PO {poNumber(vo)}</p>
              <p className="mt-0.5 text-[14.5px] text-mist">
                The kitchen answers by {friendlyTime(plannerSettings.changesAnswerBy)} {formatDay(orderDay(vo.shipment.deliveryDate))}, then pack what they agreed and drop for {formatDay(vo.shipment.deliveryDate)}.
              </p>
            </Link>
          ))}
        </>
      )}

      {drop.length > 0 && (
        <>
          <SectionLabel>Drop off</SectionLabel>
          {drop.map((vo) => (
            <section key={vo.id} className="my-2.5 rounded-card bg-white p-4">
              <div className="flex justify-between gap-2.5">
                <b className="text-[17px]">{who(vo)}</b>
                <span className="text-mist">PO {poNumber(vo)}</span>
              </div>
              <div className="mt-2">
                <span className="block font-display text-[24px] font-bold tracking-[-0.02em]">{dropPlace(vo)}</span>
                <span className="text-mist">
                  {formatDay(vo.shipment.deliveryDate)}, by {friendlyTime(vo.shipment.dropBy)}
                  {vo.shipment.sailing ? ` for the ${friendlyTime(vo.shipment.sailing)} sailing` : ""}
                </span>
              </div>
              <SeeOrder vo={vo} />
              <DropOff vo={vo} actor={actor} propertyName={who(vo)} rehearsal={!!vendor?.test} />
            </section>
          ))}
        </>
      )}

      {!loading && !todo && !waiting.length && <Empty title="Nothing to confirm or drop right now">New orders from hotels and restaurants appear here within a minute.</Empty>}

      {credits > 0 && office && (
        <Link href="/vendor/payments" className="flex min-h-14 w-full items-center gap-2.5 border-b border-line px-0.5 py-4 font-semibold">
          <span className="flex-1">
            {credits} credit request{credits > 1 ? "s" : ""} to answer
          </span>
          <Chevron />
        </Link>
      )}
      {moving.length > 0 && (
        <Link href="/vendor/on-the-way" className="flex min-h-14 w-full items-center gap-2.5 border-b border-line px-0.5 py-4 font-semibold">
          <span className="flex-1">
            Follow {moving.length} order{moving.length > 1 ? "s" : ""} on the map
          </span>
          <Chevron />
        </Link>
      )}
      <TourLink className="mt-6" video="vendors" />
      <ContactUs className="mt-3" context={vendor ? `${vendor.name} here` : ""} />
    </Screen>
  );
}

/** What's in it (founder 30/12: Chris couldn't see the items from the drop card). */
function SeeOrder({ vo }: { vo: VendorOrder }) {
  const n = vo.lines.filter((l) => (l.qtyConfirmed ?? l.qtyOrdered) > 0).length;
  return (
    <Link href={`/vendor/orders/${vo.id}`} className="mt-3 flex min-h-12 items-center justify-between rounded-xl bg-sea px-3.5 font-semibold text-palm">
      <span>See what&rsquo;s in it ({n} line{n === 1 ? "" : "s"})</span>
      <span aria-hidden>›</span>
    </Link>
  );
}
