"use client";
// Order desk answers changes with the chef on the phone. Logged as "MarketBVI · … for <property>".
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useParams } from "next/navigation";
import { OrderMessages } from "@/components/OrderMessages";
import { OrderVendorCards } from "@/components/OrderVendorCards";
import { Card, Empty, Screen, Title } from "@/components/ui";
import { orderPendingCount } from "@/domain/answers";
import { formatDay } from "@/domain/dates";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function TeamAnswer() {
  const { id } = useParams<{ id: string }>();
  const session = useSession((s) => s.session)!;
  const { data: orders, loading } = useRepo((r) => r.listAllOrders(), []);
  const order = orders?.find((o) => o.id === id);
  const { data } = useRepo((r) => (order ? r.getOrder(order.propertyId, order.id) : Promise.resolve(null)), [order?.id]);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: products = [] } = useRepo((r) => r.listProducts(""), []);
  const now = useNow();

  if (loading) return null;
  if (!order) return <Screen><Empty title="Order not found" /></Screen>;
  const property = props.find((p) => p.id === order.propertyId);
  if (!data || !property) return null;
  const pending = orderPendingCount(data.vendorOrders);

  return (
    <Screen>
      <Link href="/team" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm"><Icon name="back" size={20} /> Order desk</Link>
      <Title kicker={`${order.id} · for ${formatDay(order.requestedDate)}`}>{property.name}, with the chef</Title>
      <Card className="mb-1 bg-sand/60 text-[15px]">
        {pending ? `${pending} change${pending === 1 ? "" : "s"} to answer.` : "Everything is answered."} Each answer is logged as <b>MarketBVI · {session.userName} for {property.name}</b>.
      </Card>
      <OrderVendorCards
        vendorOrders={data.vendorOrders}
        vendors={vendors}
        products={products}
        property={property}
        actor={{ who: `MarketBVI · ${session.userName}`, onBehalfOf: property.name }}
        now={now}
      />
      <OrderMessages events={data.order.events} />
    </Screen>
  );
}
