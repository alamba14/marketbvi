"use client";
import { TourLink } from "@/components/TourLink";
import { holdText } from "@/domain/setup";
import { ContactUs } from "@/components/ContactUs";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { IslandMap, mapLeg } from "@/components/IslandMap";
import {
  headline,
  placeWords,
  stepIndex,
  SIMPLE_STEPS,
  vendorList,
} from "@/components/orderText";
import {
  ActionBanner,
  Card,
  Chevron,
  Screen,
  StageBar,
  Title,
} from "@/components/ui";
import {
  countdown,
  dayWord,
  orderDay,
  formatDay,
  friendlyTime,
  greeting,
} from "@/domain/dates";
import { earliestDeliveryDate, orderCutoff } from "@/domain/planner";
import { usd } from "@/domain/money";
import { paySettings, plannerSettings } from "@/domain/settings";
import { orderPendingCount as orderChangeCount, pendingCount } from "@/domain/answers";
import { readyToCheckIn } from "@/domain/delivery";
import { useCart, useSession } from "@/state/stores";
import { useCan } from "@/state/useCan";
import { useRepo } from "@/state/useRepo";
import { keepCheckInCopy, keepScreens } from "@/state/offlineCheckIn";

export default function Home() {
  const session = useSession((s) => s.session)!;
  const canOrder = useCan("order");
  const canPay = useCan("money");
  const propertyId = session.propertyId!;
  const { data: property } = useRepo(
    (r) => r.getProperty(propertyId),
    [propertyId],
  );
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: full = [] } = useRepo(
    async (r) =>
      Promise.all(
        (await r.listOrders(propertyId)).map((o) =>
          r.getOrder(propertyId, o.id),
        ),
      ).then((xs) => xs.filter((x) => x !== null)),
    [propertyId],
  );
  const cartLines = useCart((s) => s.carts[propertyId]?.lines.length ?? 0);
  const { data: charges = [] } = useRepo((r) => (canPay ? r.listCardCharges(propertyId) : Promise.resolve([])), [propertyId, canPay]);
  // Only charges we couldn't take (a refund that failed is retried for them, nothing for them to do).
  const failed = charges.filter((c) => c.status === "failed" && c.amount > 0);
  const failedCharge = failed.length ? { amount: failed.reduce((n, c) => n + c.amount, 0) } : null;
  // Keep a copy of every delivery on its way on the phone (and its check-in screen), so the kitchen can
  // check in with no signal even if they never opened the order itself.
  const onTheWay = useMemo(() => full.filter((d) => d.vendorOrders.some((v) => !v.checkIn && ["confirmed", "confirmed_with_changes", "dropped", "in_transit", "handed_over"].includes(v.status))), [full]);
  const { data: products = [] } = useRepo((r) => (onTheWay.length ? r.listProducts(propertyId) : Promise.resolve([])), [propertyId, onTheWay.length > 0]);
  useEffect(() => {
    if (!products.length) return;
    for (const d of onTheWay) {
      keepCheckInCopy(d, vendors, products);
      keepScreens(d.vendorOrders.filter((v) => !v.checkIn && ["dropped", "in_transit", "handed_over"].includes(v.status)).map((v) => `/buyer/orders/${d.order.id}/check-in/${v.id}`));
    }
  }, [onTheWay, vendors, products]);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const vName = (id: string) => vendors.find((v) => v.id === id)?.name ?? id;
  // The first day a new order can still make at the standard 10 am cutoff (not a day only open for late additions).
  const next = earliestDeliveryDate(now);
  const active = full.filter(
    (f) => f.order.status !== "closed" && f.order.status !== "checked_in",
  );
  const toReview = active.filter((f) => orderChangeCount(f.vendorOrders) > 0);
  const toCheckIn = active.filter((f) => f.vendorOrders.some(readyToCheckIn));
  const upcoming = [...active].sort((a, b) =>
    a.order.requestedDate.localeCompare(b.order.requestedDate),
  );
  const nx = upcoming.find((f) => !f.vendorOrders.some(readyToCheckIn));
  const legs = active.flatMap((f) =>
    f.vendorOrders.filter((v) => v.status !== "removed").map(mapLeg),
  );
  const shortName = property?.name.replace("Rosewood ", "");

  return (
    <Screen>
      <Title kicker={greeting(now)}>{shortName}</Title>
      {property?.hold && <Card className="mb-3 border-l-4 border-mango">{holdText(property)}</Card>}

      {toReview.map((f) => {
        const n = orderChangeCount(f.vendorOrders);
        const who = vendorList([
          ...new Set(
            f.vendorOrders
              .filter((v) => pendingCount(v) > 0)
              .map((v) => vName(v.vendorId)),
          ),
        ]);
        return (
          <ActionBanner
            key={f.order.id}
            tone="mango"
            action={canOrder ? "Review" : "See"}
            href={`/buyer/orders/${f.order.id}`}
          >
            {who || "Your vendors"}{" "}
            {n === 1 ? "made a change" : `made ${n} changes`} to your{" "}
            {/^(today|tomorrow)$/i.test(dayWord(f.order.requestedDate, now)) ? dayWord(f.order.requestedDate, now).toLowerCase() : dayWord(f.order.requestedDate, now)} order.{" "}
            {canOrder ? "Answer by" : "Someone who orders answers by"}{" "}
            {friendlyTime(plannerSettings.changesAnswerBy)}.
          </ActionBanner>
        );
      })}
      {toCheckIn.map((f) => (
        <ActionBanner
          key={f.order.id}
          action="Check it in"
          href={`/buyer/orders/${f.order.id}/check-in/${f.vendorOrders.find(readyToCheckIn)!.id}`} // straight to check-in: kept on the phone, works with no signal
        >
          Your{" "}
          {vendorList(
            f.vendorOrders.filter(readyToCheckIn).map((v) => vName(v.vendorId)),
          )}{" "}
          order has arrived.
        </ActionBanner>
      ))}

      <IslandMap
        legs={legs}
        label={shortName}
        note={
          active.length
            ? `${active.length} order${active.length === 1 ? "" : "s"} on the way`
            : "Nothing on the way"
        }
      />

      {nx && (
        <Link
          href={`/buyer/orders/${nx.order.id}`}
          className="mt-1.5 mb-2.5 block rounded-card bg-white p-[18px]"
        >
          <span className="block text-[14px] text-mist">Next delivery</span>
          <span className="block font-display text-[34px] leading-[1.1] font-bold tracking-[-0.025em]">
            {/^(today|tomorrow)$/i.test(dayWord(nx.order.requestedDate, now)) ? dayWord(nx.order.requestedDate, now) : formatDay(nx.order.requestedDate)}
          </span>
          <span className="mb-3 block">
            {/^(today|tomorrow)$/i.test(dayWord(nx.order.requestedDate, now)) ? `${formatDay(nx.order.requestedDate)}, ` : ""}
            {placeWords(nx.vendorOrders)}
          </span>
          <StageBar
            steps={SIMPLE_STEPS.length}
            done={stepIndex(nx.order.status)}
          />
          <span className="mt-2 block text-[14px] text-mist">
            {headline(nx.order, nx.vendorOrders)}
          </span>
        </Link>
      )}

      {failedCharge && (
        <Link href="/buyer/pay" className="my-2.5 block rounded-card bg-coral-soft p-4 text-coral">
          <b className="block">Card charge{failed.length > 1 ? "s" : ""} failed: {usd(failedCharge.amount)}</b>
          <span className="text-[14px]">Orders still go out. We retry every day; new orders pause after {paySettings.pauseOrdersAfterFailedDays} days. Update the card with the order desk.</span>
        </Link>
      )}
      {canOrder && (
        <Link
          href={cartLines ? "/buyer/cart" : "/buyer/shop"}
          className="flex w-full items-center justify-between gap-3 border-b border-line px-0.5 py-4"
        >
          <span className="text-[15px] text-mist">
            <b className="block text-[16px] text-ink">
              Order by {friendlyTime(plannerSettings.orderCutoff)}{" "}
              {["Today", "Tomorrow"].includes(dayWord(orderDay(next), now))
                ? dayWord(orderDay(next), now).toLowerCase()
                : dayWord(orderDay(next), now)}
            </b>
            for{" "}
            {dayWord(next, now).toLowerCase() === "tomorrow"
              ? "tomorrow"
              : formatDay(next)}{" "}
            · <span className="whitespace-nowrap">{countdown(orderCutoff(next), now)}</span>
          </span>
          <span className="inline-flex min-h-11 items-center rounded-xl bg-palm px-3.5 text-[14.5px] font-semibold whitespace-nowrap text-white">
            {cartLines ? `Finish order (${cartLines})` : "Start an order"}
          </span>
        </Link>
      )}

      {upcoming.length > 1 && (
        <Link
          href="/buyer/orders"
          className="flex min-h-14 w-full items-center gap-2.5 border-b border-line px-0.5 py-4 font-semibold"
        >
          <span className="flex-1">All open orders</span>
          <b className="font-semibold text-mist">{upcoming.length}</b>
          <Chevron />
        </Link>
      )}
      {canPay && (
        <Link
          href="/buyer/pay"
          className="flex min-h-14 w-full items-center gap-2.5 border-b border-line px-0.5 py-4 font-semibold"
        >
          <span className="flex-1">Pay and statements</span>
          <Chevron />
        </Link>
      )}
      <TourLink className="mt-6" />
      <ContactUs className="mt-3" context={property ? `${property.name} here` : ""} />
    </Screen>
  );
}
