"use client";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ConfirmOrder } from "@/components/ConfirmOrder";
import { ConfirmedSummary } from "@/components/ConfirmedSummary";
import { DropOff } from "@/components/vendor/DropOff";
import { Credits } from "@/components/vendor/Credits";
import { vendorStatusLabel } from "@/components/status";
import { Button, Card, Empty, Pill, Screen, Title } from "@/components/ui";
import { countdown, formatDay, formatTimestamp, friendlyTime } from "@/domain/dates";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { useCan } from "@/state/useCan";
import { dropPlace } from "@/domain/delivery";
import { poNumber } from "@/domain/po";


export default function VendorOrderPage() {
  const { id } = useParams<{ id: string }>();
  const session = useSession((s) => s.session)!;
  const office = useCan("vendorOffice");
  const vendorId = session.vendorId!;
  const { data: vo, loading } = useRepo((r) => r.getVendorOrder(vendorId, id), [vendorId, id]);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: products = [] } = useRepo((r) => r.listProducts(""), []);
  const [editing, setEditing] = useState(false);

  if (loading || !vendors.length) return null;
  if (!vo) return <Screen><Empty title="Order not found" /></Screen>;

  const vendor = vendors.find((v) => v.id === vendorId)!;
  const property = props.find((p) => p.id === vo.propertyId);
  const st = vendorStatusLabel[vo.status];
  // A change waiting for the second sign-off (two-sign-off vendors) opens straight on the confirm screen.
  const confirming = (vo.status === "sent" || editing || !!vo.confirmDraft) && vo.status !== "removed";

  return (
    <Screen className="pb-44">
      <Link href="/vendor" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm"><Icon name="back" size={20} /> Today</Link>
      <Title kicker={`PO ${poNumber(vo)}`} right={<Pill tone={st.tone}>{st.vendor}</Pill>}>
        {property?.name}
      </Title>
      <p className="-mt-1 mb-3 text-[14px] text-mist">
        {vendor.customerNumbers?.[vo.propertyId] ? <>Your account {vendor.customerNumbers[vo.propertyId]} · </> : null}
        {poNumber(vo) !== vo.id ? <>MarketBVI ref {vo.id} · </> : null}
        Please quote PO {poNumber(vo)} on your invoice
      </p>

      <Card className="mb-3">
        <p className="font-display text-lg font-bold">For {formatDay(vo.shipment.deliveryDate)}</p>
        <p className="text-mist">
          {vo.shipment.route === "vendor_delivers" ? "Deliver to" : "Drop at"} {dropPlace(vo)} by {friendlyTime(vo.shipment.dropBy)}
          {vo.shipment.sailing && ` for the ${friendlyTime(vo.shipment.sailing)} sailing`}
        </p>
        {vo.status === "sent" && (
          <p className="mt-1 text-sm text-mist">
            Confirm by {formatTimestamp(vo.confirmBy)} · <span className="font-semibold text-ink">{countdown(new Date(vo.confirmBy))}</span>
          </p>
        )}
        {vo.note && <p className="mt-2 rounded-lg bg-sand/60 px-3 py-2 text-sm">Note from the kitchen: {vo.note}</p>}
      </Card>

      {confirming ? (
        <ConfirmOrder vo={vo} vendor={vendor} products={products} propertyName={property?.name ?? ""} actor={{ who: session.userName }} onDone={() => setEditing(false)} canSetPrices={office} />
      ) : (
        <>
          {vo.status === "removed" && (
            <Card className="mb-3 border-l-4 border-l-coral">
              <p className="font-display text-lg font-bold text-coral">The kitchen removed this order</p>
              <p className="text-[15px] text-mist">They didn&rsquo;t accept the new day. Don&rsquo;t pack or drop it.</p>
            </Card>
          )}
          <Credits vo={vo} actor={{ who: session.userName }} canAnswer={office} />
          <DropOff vo={vo} actor={{ who: session.userName }} propertyName={property?.name ?? ""} rehearsal={!!vendor.test} />
          <div className="mt-3">
            <ConfirmedSummary vo={vo} />
          </div>
          <div className={vo.status === "removed" || vo.checkpoints.length > 0 ? "hidden" : "mt-3"}>
            <Button variant="secondary" full onClick={() => setEditing(true)}>
              Change my confirmation
            </Button>
          </div>
        </>
      )}
    </Screen>
  );
}
