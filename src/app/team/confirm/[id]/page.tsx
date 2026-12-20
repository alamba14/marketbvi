"use client";
// Order desk confirms for a vendor after a phone call. Logged as "MarketBVI · Order desk for <vendor>".
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useParams, useRouter } from "next/navigation";
import { ConfirmOrder } from "@/components/ConfirmOrder";
import { Card, Empty, Screen, Title } from "@/components/ui";
import { formatDay, formatTimestamp } from "@/domain/dates";
import { dropPlace } from "@/domain/delivery";
import { orderEmailLink } from "@/domain/po";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function TeamConfirm() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const session = useSession((s) => s.session)!;
  const { data: all, loading } = useRepo((r) => r.listAllVendorOrders(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: products = [] } = useRepo((r) => r.listProducts(""), []);

  if (loading || !vendors.length) return null;
  const vo = all?.find((v) => v.id === id);
  if (!vo) return <Screen><Empty title="Order not found" /></Screen>;
  const vendor = vendors.find((v) => v.id === vo.vendorId)!;
  const property = props.find((p) => p.id === vo.propertyId);
  const mail = orderEmailLink(vo, vendor, property?.name ?? "", dropPlace(vo), formatTimestamp(vo.confirmBy));

  return (
    <Screen className="pb-44">
      <Link href="/team/todo" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm"><Icon name="back" size={20} /> To do</Link>
      <Title kicker={`${vo.id} · ${property?.name} · ${formatDay(vo.shipment.deliveryDate)}`}>{vendor.name}, by phone</Title>
      <Card className="mb-3 bg-sand/60 text-[15px]">
        Go through each line with {vendor.name} on the phone ({vendor.phone}). This is logged as <b>MarketBVI · Order desk for {vendor.name}</b>.
      </Card>
      {mail && (
        <a href={mail} className="mb-3 flex min-h-12 items-center justify-center gap-2 rounded-2xl font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
          Email this order to {vendor.name}
        </a>
      )}
      {mail && (
        <p className="-mt-1.5 mb-3 text-center text-[13px] text-mist">
          To {vendor.orderEmail}{vendor.orderCc?.length ? `, copy ${vendor.orderCc.join(", ")}` : ""}. Opens your mail app.
        </p>
      )}
      <ConfirmOrder
        vo={vo}
        vendor={vendor}
        products={products}
        propertyName={property?.name ?? ""}
        actor={{ who: `MarketBVI · ${session.userName}`, onBehalfOf: vendor.name }}
        onDone={() => router.push("/team/todo")}
      />
    </Screen>
  );
}
