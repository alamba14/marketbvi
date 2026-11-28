"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { vendorStatusLabel } from "@/components/status";
import { Button, Card, Empty, Pill, Row, Screen, Title } from "@/components/ui";
import { formatDay, formatTimestamp, friendlyTime } from "@/domain/dates";
import { cents, usd } from "@/domain/money";
import { routeLabel } from "@/domain/planner";
import { plannerSettings } from "@/domain/settings";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

const dropLabel = { speedys_road_town: "Speedy's Road Town", trellis_bay_barge: "Trellis Bay barge dock" } as const;

export default function VendorOrderPage() {
  const { id } = useParams<{ id: string }>();
  const vendorId = useSession((s) => s.session!.vendorId!);
  const { data: vo, loading } = useRepo((r) => r.getVendorOrder(vendorId, id), [vendorId, id]);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);

  if (loading) return null;
  if (!vo) return <Screen><Empty title="Order not found" /></Screen>;

  const property = props.find((p) => p.id === vo.propertyId);
  const goods = cents(vo.lines.reduce((n, l) => n + l.price * l.qtyOrdered, 0));
  const st = vendorStatusLabel[vo.status];

  return (
    <Screen>
      <Link href="/vendor" className="mb-2 inline-block text-sm font-semibold text-palm">← Today</Link>
      <Title kicker={vo.id} right={<Pill tone={st.tone}>{st.vendor}</Pill>}>
        {property?.name}
      </Title>

      <Card>
        <p className="font-display text-lg font-bold">For {formatDay(vo.shipment.deliveryDate)}</p>
        <p className="text-ink/70">
          Drop at {dropLabel[vo.shipment.dropPoint]} by {vo.shipment.dropBy}
          {vo.shipment.sailing && ` for the ${vo.shipment.sailing} sailing`} · {routeLabel[vo.shipment.route]}
        </p>
        <p className="mt-1 text-sm text-ink/55">Confirm by {formatTimestamp(vo.confirmBy)} · about {vo.shipment.estBoxes} box{vo.shipment.estBoxes === 1 ? "" : "es"}</p>
      </Card>

      <Card className="mt-3">
        <h2 className="mb-1 text-lg font-bold">What to pack</h2>
        <ul className="divide-y divide-line">
          {vo.lines.map((l) => (
            <li key={l.id} className="flex justify-between gap-3 py-2.5">
              <span>
                <span className="font-display text-lg font-bold">{l.qtyOrdered}</span> <span className="text-ink/60">{l.unit}</span> · <span className="font-semibold">{l.name}</span>
                <span className="block text-sm text-ink/55">{l.pack} · {usd(l.price)}/{l.unit}</span>
              </span>
              <span className="tabular-nums">{usd(l.price * l.qtyOrdered)}</span>
            </li>
          ))}
        </ul>
        <Row strong label="Order value" value={usd(goods)} />
        {vo.note && <p className="mt-2 rounded-lg bg-sand/60 px-3 py-2 text-sm">Note from the kitchen: {vo.note}</p>}
        <p className="mt-2 text-xs text-ink/55">Paid to you in full by the buyer&rsquo;s bank on your normal terms. No commission.</p>
      </Card>

      <div className="fixed inset-x-0 bottom-16 z-10 px-4 pb-3">
        <div className="mx-auto max-w-md">
          <Button full disabled className="h-14">
            Pack and confirm by {friendlyTime(plannerSettings.vendorConfirmBy)} — coming in flow 2
          </Button>
        </div>
      </div>
    </Screen>
  );
}
