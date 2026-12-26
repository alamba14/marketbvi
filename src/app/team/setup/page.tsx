"use client";
// Kitchens and vendors (admins): everything the setup visit collects, so a new place can start without a developer.
// A new hotel/restaurant starts "pending" (can't order yet); make it active once the approver and pay day are set.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Card, Pill, Screen, Title, cx } from "@/components/ui";
import { usd } from "@/domain/money";
import { paySettings, plannerSettings, vendorOwnDelivery } from "@/domain/settings";
import { friendlyTime } from "@/domain/dates";
import { vendorChecklist, type PlaceStatus, type PropertySetup, type VendorSetup } from "@/domain/setup";
import type { VendorSetupRow } from "@/data/supabase/setup";
import type { PoSetup, Weekday } from "@/domain/types";
import { DEFAULT_PO } from "@/domain/po";
import { payWindowText } from "@/domain/settle";
import { dataSource } from "@/lib/supabase";

const DAYS: { d: Weekday; label: string }[] = [
  { d: 1, label: "Mon" }, { d: 2, label: "Tue" }, { d: 3, label: "Wed" }, { d: 4, label: "Thu" }, { d: 5, label: "Fri" }, { d: 6, label: "Sat" },
];
const STATUS: Record<PlaceStatus, { label: string; tone: "palm" | "mango" | "grey" }> = {
  active: { label: "Ordering", tone: "palm" },
  pending: { label: "Setting up", tone: "mango" },
  paused: { label: "Paused", tone: "grey" },
};
const input = "mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal";
const lbl = "mt-3 block text-[14px] font-semibold";

function DayPicker({ value, onChange, withSunday }: { value: Weekday[]; onChange: (d: Weekday[]) => void; withSunday?: boolean }) {
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {(withSunday ? [...DAYS, { d: 0 as Weekday, label: "Sun" }] : DAYS).map(({ d, label }) => {
        const on = value.includes(d);
        return (
          <button key={d} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d])} className={cx("min-h-11 min-w-12 rounded-xl px-2 text-[14px] font-semibold", on ? "bg-palm text-white" : "bg-sea text-palm")}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

const NEW_PROPERTY: PropertySetup = { name: "", kind: "restaurant", area: "north_sound", deliveryPoint: "gun_creek", bargeDays: [], payDayOfMonth: 5, approver: "", backupApprover: "", bank: "", phone: "", status: "pending" };
const NEW_VENDOR: VendorSetup = {
  name: "", short: "", dropPoints: ["speedys_road_town"], deliveryDays: [1, 2, 3, 4, 5, 6], minimumOrder: 0, phone: "", bankName: "", accountLast4: "",
  lateOrders: false, closedOnHolidays: false, orderEmail: "", orderCc: [], ownDeliveryEta: "", priceListDay: null,
};

function PropertyForm({ start, isNew, onSaved, onCancel }: { start: PropertySetup; isNew: boolean; onSaved: () => void; onCancel: () => void }) {
  const [p, setP] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof PropertySetup>(k: K, v: PropertySetup[K]) => setP((x) => ({ ...x, [k]: v }));
  return (
    <Card className="mt-3">
      <h2 className="font-display text-[20px] font-bold">{isNew ? "New hotel or restaurant" : p.name}</h2>
      {isNew && (
        <label className={lbl}>
          Name
          <input value={p.name} onChange={(e) => set("name", e.target.value)} className={input} placeholder="e.g. Bitter End" />
        </label>
      )}
      <label className={lbl}>
        Kind
        <select value={p.kind} onChange={(e) => set("kind", e.target.value as PropertySetup["kind"])} className={input}>
          <option value="hotel">Hotel</option>
          <option value="restaurant">Restaurant</option>
          <option value="beach_bar">Beach bar</option>
          <option value="caterer">Caterer</option>
        </select>
      </label>
      <label className={lbl}>
        Where
        <select value={p.area} onChange={(e) => {
            const area = e.target.value as PropertySetup["area"];
            set("area", area);
            set("deliveryPoint", area === "valley" ? "spanish_town_collect" : "gun_creek"); // the only way each area is reached
          }} className={input}>
          <option value="north_sound">North Sound</option>
          <option value="valley">The Valley</option>
        </select>
      </label>
      <label className={lbl}>
        How Speedy&rsquo;s boxes reach them
        <select value={p.deliveryPoint} onChange={(e) => set("deliveryPoint", e.target.value as PropertySetup["deliveryPoint"])} className={input}>
          <option value="gun_creek">Our driver hands over at Gun Creek</option>
          <option value="spanish_town_collect">They collect at the Spanish Town dock</option>
        </select>
      </label>
      <div className={lbl}>
        Their own barge from Trellis Bay (leave empty if none)
        <DayPicker value={p.bargeDays} onChange={(d) => set("bargeDays", d)} />
      </div>
      <label className={lbl}>
        Boat or receiving phone (the driver calls it)
        <input value={p.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" className={input} placeholder="340 1234" />
      </label>
      <label className={lbl}>
        Approver (approves pay day)
        <input value={p.approver} onChange={(e) => set("approver", e.target.value)} className={input} placeholder="Name and role, e.g. Sam, GM" />
      </label>
      <label className={lbl}>
        Backup approver
        <input value={p.backupApprover} onChange={(e) => set("backupApprover", e.target.value)} className={input} />
      </label>
      <label className={lbl}>
        Their bank (for the pay-day file{paySettings.bankDetailsRequired ? "" : ", can wait"})
        <input value={p.bank} onChange={(e) => set("bank", e.target.value)} className={input} placeholder="e.g. FirstBank" />
      </label>
      <p className="mt-3 text-[14px] text-mist">
        Pay day is the same for everyone: each month closes on its last day, and vendors are paid {payWindowText()}.
      </p>
      <label className={lbl}>
        Status
        <select value={p.status} onChange={(e) => set("status", e.target.value as PlaceStatus)} className={input}>
          <option value="pending">Setting up — can&rsquo;t order yet</option>
          <option value="active">Ordering</option>
          <option value="paused">Paused</option>
        </select>
        <span className="mt-1 block text-[13.5px] font-normal text-mist">
          Setting up and Paused only stop new orders. Deliveries already on their way, credits and pay day carry on.
        </span>
      </label>
      <PoSection po={p.po ?? DEFAULT_PO} onChange={(po) => set("po", po)} />
      {error && <p className="mt-3 font-semibold text-coral">{error}</p>}
      <Button
        size="big"
        onClick={async () => {
          setError(null);
          const res = await fetch("/api/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ what: "property", data: p, isNew }) });
          const body = await res.json();
          if (!res.ok) return setError(body.error);
          onSaved();
        }}
      >
        {isNew ? "Add hotel or restaurant" : "Save"}
      </Button>
      <button onClick={onCancel} className="mt-1 min-h-11 w-full font-semibold text-palm">
        Cancel
      </button>
    </Card>
  );
}

/** What's done and what's left for a vendor to take orders (consolidation, pay day, confirmations). */
const SHORT_MISSING: Record<string, string> = {
  "Delivery days, drop point and minimum": "days and drop point",
  "Phone for the order desk and kitchens": "phone",
  "Bank for pay day": "bank",
  "Price list": "price list",
  "Someone in the app to confirm orders": "office in the app",
};

const PO_MODES: { mode: PoSetup["mode"]; label: string; hint: string }[] = [
  { mode: "marketbvi", label: "Use MarketBVI numbers", hint: "MB-3001-MF" },
  { mode: "series", label: "Their own series", hint: "Their prefix and the next number" },
  { mode: "chef", label: "Chef types it at checkout", hint: "From their own system" },
];

function PoSection({ po, onChange }: { po: PoSetup; onChange: (po: PoSetup) => void }) {
  const set = <K extends keyof PoSetup>(k: K, v: PoSetup[K]) => onChange({ ...po, [k]: v });
  const example = po.mode === "series" ? `${po.prefix.trim().toUpperCase() || "IKG-"}${po.start || 1}` : po.mode === "chef" ? "the number the chef types" : "MB-3001-MF";
  return (
    <>
      <h3 className="mt-5 font-display text-[17px] font-bold">Purchase orders</h3>
      <p className="text-[13px] text-mist">Every order gets one PO per vendor. The kitchen, the vendor and MarketBVI all use the same number.</p>
      <div className="mt-2 grid gap-2">
        {PO_MODES.map((m) => (
          <label key={m.mode} className={cx("flex min-h-12 items-center gap-3 rounded-[14px] px-3 py-2", po.mode === m.mode ? "bg-sea ring-2 ring-palm" : "bg-sea/50")}>
            <input type="radio" name="po-mode" checked={po.mode === m.mode} onChange={() => set("mode", m.mode)} className="size-5 accent-palm" />
            <span>
              <b className="block font-semibold">{m.label}</b>
              <span className="text-[13px] text-mist">{m.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {po.mode === "series" && (
        <div className="mt-1 grid grid-cols-2 gap-2">
          <label className={lbl}>
            Prefix
            <input value={po.prefix} onChange={(e) => set("prefix", e.target.value.toUpperCase())} className={input} placeholder="IKG-" />
          </label>
          <label className={lbl}>
            Next number
            <input type="number" min={1} value={po.start} onChange={(e) => set("start", Number(e.target.value))} className={input} />
          </label>
        </div>
      )}
      <p className="mt-2 rounded-xl bg-sand/60 px-3 py-2 text-[14px]">
        Next PO: <b className="font-semibold">{example}</b>
      </p>
    </>
  );
}

function Checklist({ v, counts }: { v: VendorSetup; counts: { products: number; office: number } }) {
  const c = vendorChecklist(v, counts);
  return (
    <div className={cx("mt-3 rounded-xl p-3", c.ready ? "bg-sea" : "bg-mango-soft")}>
      <b className="block text-[15px]">{c.ready ? "Ready to take orders" : `${c.missing} thing${c.missing === 1 ? "" : "s"} left before orders`}</b>
      <ul className="mt-1.5 space-y-1.5 text-[14px]">
        {c.items.map((i) => (
          <li key={i.label} className="flex gap-2">
            <Icon name={i.ok ? "check" : "alert"} size={16} className={cx("mt-0.5 shrink-0", i.ok ? "text-palm" : "text-coral")} />
            <span>
              {i.label}
              {!i.ok && (
                <span className="block text-mist">
                  {i.fix === "Import their price list" ? (
                    <Link href="/team/catalog" className="font-semibold text-palm underline">Import their price list</Link>
                  ) : i.fix.startsWith("Invite") ? (
                    <>
                      <Link href="/team/invites" className="font-semibold text-palm underline">Invite their office with a QR</Link>. Until then the order desk confirms by phone.
                    </>
                  ) : (
                    i.fix
                  )}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VendorForm({ start, counts, isNew, kitchens, onSaved, onCancel }: { start: VendorSetup; counts?: { products: number; office: number }; isNew: boolean; kitchens: { id?: string; name: string; test: boolean }[]; onSaved: () => void; onCancel: () => void }) {
  const [v, setV] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof VendorSetup>(k: K, val: VendorSetup[K]) => setV((x) => ({ ...x, [k]: val }));
  // "No code needed": a vendor with no customer numbers yet starts ticked; untick to type them.
  const [noCodes, setNoCodes] = useState(() => !Object.values(v.customerNumbers ?? {}).some((n) => n.trim()));
  const toggleDrop = (d: VendorSetup["dropPoints"][number]) => set("dropPoints", v.dropPoints.includes(d) ? v.dropPoints.filter((x) => x !== d) : [...v.dropPoints, d]);
  return (
    <Card className="mt-3">
      <h2 className="font-display text-[20px] font-bold">{isNew ? "New vendor" : v.name}</h2>
      {!isNew && counts && <Checklist v={v} counts={counts} />}
      {isNew && (
        <label className={lbl}>
          Name
          <input value={v.name} onChange={(e) => set("name", e.target.value)} className={input} placeholder="e.g. Island Fish Co" />
        </label>
      )}
      <label className={lbl}>
        Short code (in order numbers, e.g. MB-3001-RW)
        <input value={v.short} onChange={(e) => set("short", e.target.value.toUpperCase().slice(0, 4))} className={input} placeholder="IFC" />
      </label>
      <div className={lbl}>
        Where they drop
        <div className="mt-1 flex flex-wrap gap-1.5">
          {(
            [
              ["speedys_road_town", "Speedy's, Road Town"],
              ["trellis_bay_barge", "Trellis Bay barge"],
              ["vendor_virgin_gorda", "They deliver on Virgin Gorda"],
            ] as const
          ).map(([d, label]) => (
            <button key={d} type="button" aria-pressed={v.dropPoints.includes(d)} onClick={() => toggleDrop(d)} className={cx("min-h-11 rounded-xl px-3 text-[14px] font-semibold", v.dropPoints.includes(d) ? "bg-palm text-white" : "bg-sea text-palm")}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {v.dropPoints.includes("vendor_virgin_gorda") && (
        <label className={lbl}>
          When they arrive at Gun Creek (no ferry, no MarketBVI car)
          <input type="time" value={v.ownDeliveryEta} onChange={(e) => set("ownDeliveryEta", e.target.value)} className={input} placeholder={vendorOwnDelivery.defaultEta} />
        </label>
      )}
      <div className={lbl}>
        Delivery days
        <DayPicker value={v.deliveryDays} onChange={(d) => set("deliveryDays", d)} />
      </div>
      <label className={lbl}>
        Minimum order, $ (0 for none)
        <input type="number" min={0} step="1" value={v.minimumOrder} onChange={(e) => set("minimumOrder", Number(e.target.value))} className={input} />
      </label>
      <h3 className="mt-5 font-display text-[17px] font-bold">Ordering</h3>
      <p className="text-[13px] text-mist">
        Every vendor gets its combined order by 10:30 am the weekday before delivery (kitchens order by {friendlyTime(plannerSettings.orderCutoff)}) and confirms by {friendlyTime(plannerSettings.vendorConfirmBy)}.
      </p>
      <label className="mt-3 flex min-h-11 items-center gap-2.5 font-semibold">
        <input type="checkbox" checked={v.lateOrders} onChange={(e) => set("lateOrders", e.target.checked)} className="size-5 accent-palm" />
        Takes late additions until {friendlyTime(plannerSettings.lateOrdersUntil)}
      </label>
      <label className="mt-3 flex min-h-11 items-center gap-2.5 font-semibold">
        <input type="checkbox" checked={v.closedOnHolidays} onChange={(e) => set("closedOnHolidays", e.target.checked)} className="size-5 accent-palm" />
        Closed on public holidays
      </label>
      <label className="mt-3 flex min-h-11 items-start gap-2.5 font-semibold">
        <input type="checkbox" checked={!!v.twoPersonConfirm} onChange={(e) => set("twoPersonConfirm", e.target.checked)} className="mt-0.5 size-5 accent-palm" />
        <span>
          Two people sign off each order
          <span className="block text-[13px] font-normal text-mist">One person confirms what&rsquo;s packed, a different person approves it before the kitchen sees it. Give both a login.</span>
        </span>
      </label>
      <label className={lbl}>
        New price list every week (we remind them and the order desk that morning)
        <select
          value={v.priceListDay ?? ""}
          onChange={(e) => set("priceListDay", e.target.value ? (Number(e.target.value) as Weekday) : null)}
          className={input}
        >
          <option value="">No, prices don&rsquo;t change weekly</option>
          {DAYS.map(({ d, label }) => (
            <option key={d} value={d}>Every {label}</option>
          ))}
        </select>
      </label>
      <label className={lbl}>
        Order email (where the order desk sends their orders)
        <input value={v.orderEmail} onChange={(e) => set("orderEmail", e.target.value)} inputMode="email" className={input} placeholder="orders@vendor.com" />
      </label>
      <div className={lbl}>
        Also send every order to
        {(v.orderCc.length ? v.orderCc : [""]).map((e, i, all) => (
          <div key={i} className="mt-1.5 flex gap-2">
            <input
              value={e}
              onChange={(ev) => set("orderCc", all.map((x, j) => (j === i ? ev.target.value : x)))}
              type="email"
              inputMode="email"
              autoComplete="off"
              aria-label={`Copy email ${i + 1}`}
              className={cx(input, "mt-0 min-w-0 flex-1")}
              placeholder="name@vendor.com"
            />
            {(all.length > 1 || e) && (
              <button type="button" onClick={() => set("orderCc", all.filter((_, j) => j !== i))} className="min-h-11 rounded-xl px-3 text-[14px] font-semibold text-coral" aria-label={`Remove ${e || "this email"}`}>
                Remove
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={() => set("orderCc", [...(v.orderCc.length ? v.orderCc : [""]), ""])} className="mt-1.5 min-h-11 text-[14px] font-semibold text-palm">
          + Add another email
        </button>
      </div>
      <label className={lbl}>
        Phone (the order desk calls it)
        <input value={v.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" className={input} placeholder="340 1234" />
      </label>
      <h3 className="mt-5 font-display text-[17px] font-bold">Their customer numbers</h3>
      <p className="text-[13px] text-mist">The number they use for each kitchen in their own system. It goes on every PO and order, so they find it straight away.</p>
      <label className="mt-2 flex min-h-11 items-center gap-2.5 font-semibold">
        <input
          type="checkbox"
          checked={noCodes}
          onChange={(e) => {
            setNoCodes(e.target.checked);
            if (e.target.checked) set("customerNumbers", {});
          }}
          className="size-5 accent-palm"
        />
        No code needed (they don&rsquo;t use customer numbers)
      </label>
      {!noCodes && kitchens.filter((k) => !k.test && k.id).map((k) => (
        <label key={k.id} className="mt-2 grid grid-cols-[1fr_1fr] items-center gap-2 text-[15px] font-semibold">
          {k.name}
          <input
            value={v.customerNumbers?.[k.id!] ?? ""}
            onChange={(e) => set("customerNumbers", { ...(v.customerNumbers ?? {}), [k.id!]: e.target.value })}
            className={cx(input, "mt-0")}
            placeholder="Their number"
          />
        </label>
      ))}
      <label className={lbl}>
        Their bank (for remittances{paySettings.bankDetailsRequired ? "" : ", can wait"})
        <input value={v.bankName} onChange={(e) => set("bankName", e.target.value)} className={input} placeholder="e.g. CIBC" />
      </label>
      <label className={lbl}>
        Last 4 digits of their account
        <input value={v.accountLast4} onChange={(e) => set("accountLast4", e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" className={input} placeholder="1234" />
      </label>
      <p className="mt-1 text-[13px] text-mist">Only the last 4 digits. The full account goes on the bank form at the setup visit, never in the app.</p>
      {error && <p className="mt-3 font-semibold text-coral">{error}</p>}
      <Button
        size="big"
        onClick={async () => {
          setError(null);
          const res = await fetch("/api/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ what: "vendor", data: v, isNew }) });
          const body = await res.json();
          if (!res.ok) return setError(body.error);
          onSaved();
        }}
      >
        {isNew ? "Add vendor" : "Save"}
      </Button>
      <button onClick={onCancel} className="mt-1 min-h-11 w-full font-semibold text-palm">
        Cancel
      </button>
    </Card>
  );
}

export default function Setup() {
  const [tab, setTab] = useState<"kitchens" | "vendors">("kitchens");
  const [data, setData] = useState<{ properties: (PropertySetup & { test: boolean })[]; vendors: VendorSetupRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ kind: "property"; p: PropertySetup; isNew: boolean } | { kind: "vendor"; v: VendorSetup; isNew: boolean; counts?: { products: number; office: number } } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/setup");
    const body = await res.json();
    if (!res.ok) return setError(body.error);
    setData(body);
  }, []);
  useEffect(() => {
    if (dataSource === "supabase") load();
  }, [load]);

  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>Kitchens and vendors</Title>
        <Card className="text-mist">On the live app, admins add and set up hotels, restaurants and vendors here.</Card>
      </Screen>
    );

  const done = (what: string) => {
    setEditing(null);
    setSaved(what);
    load();
  };

  if (editing)
    return (
      <Screen>
        {editing.kind === "property" ? (
          <PropertyForm start={editing.p} isNew={editing.isNew} onSaved={() => done("Saved. New orders use it straight away.")} onCancel={() => setEditing(null)} />
        ) : (
          <VendorForm start={editing.v} counts={editing.counts} isNew={editing.isNew} kitchens={data?.properties ?? []} onSaved={() => done("Saved. New orders use it straight away. Import their products in Catalog import.")} onCancel={() => setEditing(null)} />
        )}
      </Screen>
    );

  return (
    <Screen>
      <Link href="/team" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> Orders
      </Link>
      <Title sub="Everything from the setup visit. Then invite their people with a link or QR code.">Kitchens and vendors</Title>
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-white p-1">
        {(["kitchens", "vendors"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cx("min-h-11 rounded-xl font-semibold", tab === t ? "bg-palm text-white" : "text-palm")}>
            {t === "kitchens" ? "Hotels and restaurants" : "Vendors"}
          </button>
        ))}
      </div>
      {saved && <p className="mb-2 rounded-xl bg-palm-soft px-3 py-2.5 text-[14px] font-semibold text-palm">{saved}</p>}
      {error && <p className="mb-2 font-semibold text-coral">{error}</p>}
      {!data && !error && <p className="text-mist">Loading…</p>}
      {data && tab === "kitchens" && (
        <>
          <Button variant="secondary" onClick={() => setEditing({ kind: "property", p: NEW_PROPERTY, isNew: true })}>
            + Add a hotel or restaurant
          </Button>
          <ul className="mt-2">
            {data.properties.map((p) => (
              <li key={p.id}>
                <button onClick={() => setEditing({ kind: "property", p, isNew: false })} className="my-2 block w-full rounded-card bg-white p-4 text-left">
                  <span className="flex items-start justify-between gap-2">
                    <b>{p.name}</b>
                    <span className="flex gap-1">
                      {p.test && <Pill tone="grey">Test</Pill>}
                      <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Pill>
                    </span>
                  </span>
                  <span className="mt-1 block text-[13.5px] text-mist">
                    {p.area === "valley" ? "Valley" : "North Sound"} · {p.deliveryPoint === "gun_creek" ? "Gun Creek" : "collects at Spanish Town"}
                    {p.bargeDays.length ? " · own barge" : ""}
                  </span>
                  <span className={cx("block text-[13.5px]", p.approver ? "text-mist" : "font-semibold text-coral")}>
                    {p.approver ? `Approver: ${p.approver}` : "No approver yet"} · {p.phone ? `boat ${p.phone}` : "no boat phone"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {data && tab === "vendors" && (
        <>
          <Button variant="secondary" onClick={() => setEditing({ kind: "vendor", v: NEW_VENDOR, isNew: true })}>
            + Add a vendor
          </Button>
          <ul className="mt-2">
            {data.vendors.map((v) => (
              <li key={v.id}>
                <button onClick={() => setEditing({ kind: "vendor", v, isNew: false, counts: { products: v.products, office: v.office } })} className="my-2 block w-full rounded-card bg-white p-4 text-left">
                  <span className="flex items-start justify-between gap-2">
                    <b>
                      {v.name} <span className="font-normal text-mist">({v.short})</span>
                    </b>
                    <span className="flex gap-1.5">
                      {v.test && <Pill tone="grey">Test</Pill>}
                      {vendorChecklist(v, v).ready ? <Pill tone="palm">Ready</Pill> : <Pill tone="mango">{vendorChecklist(v, v).missing} to finish</Pill>}
                    </span>
                  </span>
                  <span className="mt-1 block text-[13.5px] text-mist">
                    {v.dropPoints.map((d) => (d === "trellis_bay_barge" ? "Trellis Bay barge" : d === "vendor_virgin_gorda" ? "Delivers on Virgin Gorda" : "Speedy's")).join(" + ")} ·{" "}
                    {DAYS.filter(({ d }) => v.deliveryDays.includes(d)).map((x) => x.label).join(" ")} · minimum {v.minimumOrder ? usd(v.minimumOrder) : "none"}
                    {v.lateOrders ? ` · late additions until ${friendlyTime(plannerSettings.lateOrdersUntil)}` : ""}
                    {v.closedOnHolidays ? " · closed on holidays" : ""}
                    {v.priceListDay ? ` · new prices every ${DAYS.find(({ d }) => d === v.priceListDay)?.label}` : ""}
                  </span>
                  {!vendorChecklist(v, v).ready && (
                    <span className="block text-[13.5px] font-semibold text-coral">
                      Missing: {vendorChecklist(v, v).items.filter((i) => !i.ok).map((i) => SHORT_MISSING[i.label.split(":")[0]] ?? i.label.toLowerCase()).join(", ")}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Screen>
  );
}
