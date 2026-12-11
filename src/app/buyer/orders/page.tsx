"use client";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { headline, headlineTone } from "@/components/orderText";
import { ButtonLink, Chevron, Empty, Pill, Screen, SectionLabel, Title } from "@/components/ui";
import { dayWord, formatDay } from "@/domain/dates";
import { usd } from "@/domain/money";
import type { Order, VendorOrder } from "@/domain/types";
import { useSession } from "@/state/stores";
import { useNow } from "@/state/useNow";
import { useRepo } from "@/state/useRepo";

type Full = { order: Order; vendorOrders: VendorOrder[] };

export default function Orders() {
  const propertyId = useSession((s) => s.session!.propertyId!);
  const now = useNow();
  const { data: full = [], loading } = useRepo(
    async (r) => Promise.all((await r.listOrders(propertyId)).map((o) => r.getOrder(propertyId, o.id))).then((xs) => xs.filter((x): x is Full => x !== null)),
    [propertyId],
  );
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const vName = (id: string) => vendors.find((v) => v.id === id)?.name ?? id;
  const isDone = (f: Full) => f.order.status === "checked_in" || f.order.status === "closed";
  const open = full.filter((f) => !isDone(f)).sort((a, b) => a.order.requestedDate.localeCompare(b.order.requestedDate));
  const past = full.filter(isDone).sort((a, b) => b.order.requestedDate.localeCompare(a.order.requestedDate));

  const row = (f: Full) => {
    const goods = f.order.estimatedCharges.reduce((n, d) => n + d.charges.goods, 0);
    const rel = dayWord(f.order.requestedDate, now);
    return (
      <li key={f.order.id}>
        <Link href={`/buyer/orders/${f.order.id}`} className="flex min-h-16 w-full items-center gap-2.5 py-3.5">
          <span className="min-w-0 flex-1">
            <span className="flex justify-between gap-2.5">
              <b className="font-display text-[16.5px] font-bold">
                {formatDay(f.order.requestedDate)}
                {(rel === "Today" || rel === "Tomorrow") && <small className="font-sans text-[13px] font-medium text-mist"> {rel.toLowerCase()}</small>}
              </b>
              <b className="tabular">{usd(goods)}</b>
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-2">
              <Pill tone={headlineTone(f.order, f.vendorOrders)}>{headline(f.order, f.vendorOrders)}</Pill>
            </span>
            <span className="mt-1.5 block text-[13.5px] text-mist">
              {f.order.id} · {[...new Set(f.vendorOrders.filter((v) => v.status !== "removed").map((v) => vName(v.vendorId)))].join(", ")}
            </span>
          </span>
          <Chevron />
        </Link>
      </li>
    );
  };

  return (
    <Screen>
      <Title>Orders</Title>
      {!loading && !full.length && (
        <Empty title="No orders yet" icon={<Icon name="box" size={26} />}>
          <ButtonLink href="/buyer/shop" className="mt-3">
            Start an order
          </ButtonLink>
        </Empty>
      )}
      {open.length > 0 && (
        <>
          <SectionLabel>On the way</SectionLabel>
          <ul className="rounded-card bg-white px-3.5 [&>li]:border-b [&>li]:border-line [&>li:last-child]:border-b-0">{open.map(row)}</ul>
        </>
      )}
      {past.length > 0 && (
        <>
          <SectionLabel>Delivered</SectionLabel>
          <ul className="rounded-card bg-white px-3.5 [&>li]:border-b [&>li]:border-line [&>li:last-child]:border-b-0">{past.map(row)}</ul>
        </>
      )}
    </Screen>
  );
}
