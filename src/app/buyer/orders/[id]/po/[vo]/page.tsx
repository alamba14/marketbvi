"use client";
// Purchase order (founder, 15/12): what the kitchen files for accounting. One per vendor; the PO number is the one
// the vendor sees and quotes on its invoice. Download as PDF (the browser's print to PDF) or CSV for an import.
import Link from "next/link";
import { useParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Button, Card, Empty, Pill, Screen } from "@/components/ui";
import { usd } from "@/domain/money";
import { poCsv, poDocument } from "@/domain/po";
import { qtyUnit } from "@/domain/words";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function PurchaseOrder() {
  const { id, vo: voId } = useParams<{ id: string; vo: string }>();
  const propertyId = useSession((s) => s.session)!.propertyId!;
  const { data, loading } = useRepo((r) => r.getOrder(propertyId, id), [propertyId, id]);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: products = [] } = useRepo((r) => r.listProducts(propertyId), [propertyId]);
  const { data: property } = useRepo((r) => r.getProperty(propertyId), [propertyId]);

  if (loading || !vendors.length || !property) return null;
  const vo = data?.vendorOrders.find((v) => v.id === voId);
  const vendor = vo && vendors.find((v) => v.id === vo.vendorId);
  if (!data || !vo || !vendor) return <Screen><Empty title="Purchase order not found" /></Screen>;
  const d = poDocument(vo, property, vendor, products, data.order.placedAt);

  return (
    <Screen className="print:max-w-none print:p-0">
      <Link href={`/buyer/orders/${id}`} className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm print:hidden">
        <Icon name="back" size={20} /> Order {id}
      </Link>
      <Card className="mt-2 print:shadow-none print:ring-0">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[13px] text-mist">Purchase order</p>
            <h1 className="font-display text-[28px] font-bold leading-tight">{d.number}</h1>
            {d.number !== d.ref && <p className="text-[13.5px] text-mist">MarketBVI ref {d.ref}</p>}
          </div>
          <Pill tone={d.status === "Confirmed by vendor" ? "palm" : d.status === "Removed" ? "coral" : "mango"}>{d.status}</Pill>
        </div>
        <p className="mt-1 text-[13.5px] text-mist">Ordered {d.orderedAt}</p>
        <p className="hidden text-[12.5px] text-mist print:block">Ordered through MarketBVI · marketbvi.vercel.app</p>

        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[14px]">
          <div>
            <dt className="text-[12.5px] text-mist">Buyer</dt>
            <dd className="font-semibold">{d.buyer}</dd>
          </div>
          <div>
            <dt className="text-[12.5px] text-mist">Vendor</dt>
            <dd className="font-semibold">{d.vendor}</dd>
            {d.account && <dd className="text-[13px]">Account {d.account}</dd>}
          </div>
          <div className="col-span-2">
            <dt className="text-[12.5px] text-mist">Delivery</dt>
            <dd className="font-semibold">{d.delivery}</dd>
          </div>
        </dl>

        <table className="mt-4 w-full table-fixed text-[13.5px]">
          <thead>
            <tr className="border-b border-line text-left text-[12px] text-mist">
              <th className="w-[26%] py-1.5 font-normal">Their code</th>
              <th className="py-1.5 font-normal">Item</th>
              <th className="w-[22%] py-1.5 text-right font-normal">Total</th>
            </tr>
          </thead>
          <tbody>
            {d.lines.map((l, i) => (
              <tr key={i} className="border-b border-line align-top">
                <td className="py-2 pr-2 font-mono text-[12.5px] break-all">{l.code || "—"}</td>
                <td className="py-2">
                  {l.item}
                  <span className="block text-[12.5px] text-mist">
                    {qtyUnit(l.qty, l.unit)} × {usd(l.price)}
                  </span>
                </td>
                <td className="py-2 text-right tabular">{usd(l.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} className="pt-2.5 text-right font-semibold">Goods total</td>
              <td className="pt-2.5 text-right font-display text-[17px] font-bold tabular">{usd(d.goods)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-3 text-[13px] text-mist">
          Fish and meat sold by weight are invoiced at the real weight. MarketBVI charges are billed separately.
          {" "}Please quote PO {d.number}{d.account ? ` and account ${d.account}` : ""} on your invoice.
        </p>
      </Card>

      <div className="mt-3 grid gap-2 print:hidden">
        <Button size="big" onClick={() => window.print()}>
          Download PDF
        </Button>
        <Button variant="secondary" full onClick={() => download(`${d.number}.csv`, poCsv(d))}>
          Download CSV
        </Button>
      </div>
    </Screen>
  );
}
