"use client";
// People and access (MarketBVI admins): everyone who has signed in, what they can use,
// and a quick way to give someone their role. New people sign in with Google first,
// then appear here under "Waiting for access".
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Card, Pill, Screen, SectionLabel, Title, cx } from "@/components/ui";
import type { Person, Role } from "@/data/supabase/people";
import { formatTimestamp } from "@/domain/dates";
import { dataSource } from "@/lib/supabase";
import { useRepo } from "@/state/useRepo";

const ROLES: { role: Role; label: string; group: "buyer" | "vendor" | "team" }[] = [
  { role: "chef", label: "Chef (orders)", group: "buyer" },
  { role: "bartender", label: "Bartender (orders)", group: "buyer" },
  { role: "purchasing", label: "Purchasing (orders, approves pay)", group: "buyer" },
  { role: "accounts", label: "Accounts (approves pay)", group: "buyer" },
  { role: "owner", label: "Owner / GM", group: "buyer" },
  { role: "receiver", label: "Receiving (checks in)", group: "buyer" },
  { role: "vendor_admin", label: "Vendor (confirms, gets paid)", group: "vendor" },
  { role: "vendor_staff", label: "Vendor packing", group: "vendor" },
  { role: "order_desk", label: "MarketBVI order desk", group: "team" },
  { role: "driver", label: "Driver", group: "team" },
  { role: "account_manager", label: "MarketBVI account manager", group: "team" },
  { role: "admin", label: "MarketBVI admin (manages people)", group: "team" },
];
const CHANNELS: { value: Person["alertChannel"]; label: string }[] = [
  { value: "sms", label: "Text" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "off", label: "Off" },
];

/** Phone for text alerts: shown on each person, edited in place. */
function Texts({ p, onSaved }: { p: Person; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(p.phone ?? "");
  const [channel, setChannel] = useState<Person["alertChannel"]>(p.phone ? p.alertChannel : "sms");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tested, setTested] = useState<string | null>(null);
  if (!editing)
    return (
      <div className="mt-2.5 text-[14px]">
        <div className="flex items-center justify-between gap-2">
          <span className={p.phone && p.alertChannel !== "off" ? "" : "text-mist"}>
            Alerts: {p.phone ? `${p.phone} · ${CHANNELS.find((c) => c.value === p.alertChannel)?.label}` : "no phone yet"}
          </span>
          <span className="flex">
            {p.phone && p.alertChannel !== "off" && (
              // Check their phone gets alerts, e.g. while onboarding them in person (founder 18/12).
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setTested(null);
                  const res = await fetch("/api/alerts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: p.userId }) });
                  const body = await res.json();
                  setBusy(false);
                  setTested(res.ok ? body.message : body.error);
                }}
                className="min-h-11 rounded-xl px-3 font-semibold text-palm"
              >
                Send test
              </button>
            )}
            <button onClick={() => setEditing(true)} className="min-h-11 rounded-xl px-3 font-semibold text-palm">
              {p.phone ? "Change" : "Add phone"}
            </button>
          </span>
        </div>
        {tested && <p className="mt-1 text-[13.5px] text-mist">{tested}</p>}
      </div>
    );
  return (
    <div className="mt-3 space-y-2 rounded-2xl bg-sea p-3">
      <label className="block text-[14px] font-semibold">
        Mobile number
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="340 1234 or +1 284 340 1234" className="mt-1 min-h-12 w-full rounded-[14px] bg-white px-3 font-normal" />
      </label>
      <div className="flex gap-1.5" role="radiogroup" aria-label="How to send alerts">
        {CHANNELS.map((c) => (
          <button key={c.value} role="radio" aria-checked={channel === c.value} onClick={() => setChannel(c.value)} className={cx("min-h-11 flex-1 rounded-xl text-[14px] font-semibold", channel === c.value ? "bg-palm text-white" : "bg-white text-palm")}>
            {c.label}
          </button>
        ))}
      </div>
      {error && <p className="text-[14px] font-semibold text-coral">{error}</p>}
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const res = await fetch("/api/people", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: p.userId, phone, channel }) });
            const body = await res.json();
            setBusy(false);
            if (!res.ok) return setError(body.error);
            setEditing(false);
            onSaved();
          }}
        >
          Save
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** Lost or new phone: remove their two-step code; the app walks them through setup next time. */
function ResetTwoStep({ p }: { p: Person }) {
  const [step, setStep] = useState<"idle" | "confirm" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  if (step === "done") return <p className="mt-1 text-[13.5px] text-palm">Two-step code reset. They set up a new one next time.</p>;
  return (
    <div className="mt-1 text-[14px]">
      {step === "idle" ? (
        <button onClick={() => setStep("confirm")} className="min-h-11 font-semibold text-palm">
          Reset two-step code
        </button>
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-mist">Lost or new phone? They&rsquo;ll set it up again.</span>
          <button
            onClick={async () => {
              setError(null);
              const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "resetTwoStep", userId: p.userId }) });
              const body = await res.json();
              if (!res.ok) return setError(body.error);
              setStep("done");
            }}
            className="min-h-11 rounded-xl bg-coral px-3 font-semibold text-white"
          >
            Reset
          </button>
          <button onClick={() => setStep("idle")} className="min-h-11 px-2 font-semibold text-palm">
            Cancel
          </button>
        </span>
      )}
      {error && <p className="text-coral">{error}</p>}
    </div>
  );
}

const label = (r: Role) => ROLES.find((x) => x.role === r)?.label.split(" (")[0] ?? r;

export default function People() {
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<{ role: Role; target: string }>({ role: "chef", target: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/people");
    const body = await res.json();
    if (!res.ok) return setError(body.error ?? "Couldn't load people");
    setPeople(body as Person[]);
  }, []);
  useEffect(() => {
    if (dataSource === "supabase") load();
  }, [load]);

  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>People</Title>
        <Card className="text-mist">In the demo everyone signs in with the demo buttons. On the live app, this is where you give each person their role after they sign in with Google.</Card>
      </Screen>
    );

  const where = (m: Person["memberships"][number]) =>
    m.propertyId ? props.find((p) => p.id === m.propertyId)?.name ?? m.propertyId : m.vendorId ? vendors.find((v) => v.id === m.vendorId)?.name ?? m.vendorId : "MarketBVI";
  const group = ROLES.find((r) => r.role === form.role)!.group;

  async function give(userId: string) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/people", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId, role: form.role, propertyId: group === "buyer" ? form.target : undefined, vendorId: group === "vendor" ? form.target : undefined }),
    });
    const body = await res.json();
    setBusy(false);
    if (!res.ok) return setError(body.error);
    setOpen(null);
    load();
  }
  async function remove(id: string) {
    setError(null);
    const res = await fetch(`/api/people?membership=${id}`, { method: "DELETE" });
    const body = await res.json();
    if (!res.ok) return setError(body.error);
    load();
  }

  const waiting = (people ?? []).filter((p) => !p.memberships.length);
  const active = (people ?? []).filter((p) => p.memberships.length);

  const card = (p: Person) => (
    <li key={p.userId} className="my-2.5 rounded-card bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          <b className="block truncate">{p.name}</b>
          <span className="block truncate text-[13.5px] text-mist">{p.email}</span>
          <span className="block text-[12.5px] text-mist">Last signed in {formatTimestamp(p.lastSeen)}</span>
        </span>
        {!p.memberships.length && <Pill tone="mango">No access yet</Pill>}
      </div>
      {p.memberships.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5">
          {p.memberships.map((m) => (
            <li key={m.id} className="flex items-center gap-1 rounded-full bg-palm-soft py-1 pr-1 pl-2.5 text-[13px] font-semibold text-palm">
              {label(m.role)}, {where(m)}
              <button onClick={() => remove(m.id)} aria-label={`Remove ${label(m.role)}`} className="grid h-7 w-7 place-items-center rounded-full hover:bg-white">
                <Icon name="x" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Texts p={p} onSaved={load} />
      {p.memberships.length > 0 && <ResetTwoStep p={p} />}
      {open === p.userId ? (
        <div className="mt-3 space-y-2 rounded-2xl bg-sea p-3">
          <label className="block text-[14px] font-semibold">
            Role
            <select value={form.role} onChange={(e) => setForm({ role: e.target.value as Role, target: "" })} className="mt-1 min-h-12 w-full rounded-[14px] bg-white px-3 font-normal">
              {ROLES.map((r) => (
                <option key={r.role} value={r.role}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          {group !== "team" && (
            <label className="block text-[14px] font-semibold">
              {group === "buyer" ? "Hotel or restaurant" : "Vendor"}
              <select value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} className="mt-1 min-h-12 w-full rounded-[14px] bg-white px-3 font-normal">
                <option value="">Pick one</option>
                {(group === "buyer" ? props : vendors).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || (group !== "team" && !form.target)} onClick={() => give(p.userId)}>
              Give access
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setOpen(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => {
            setOpen(p.userId);
            setForm({ role: "chef", target: "" });
          }}
          className={cx("mt-3 inline-flex min-h-11 items-center rounded-xl px-3.5 text-[14.5px] font-semibold", p.memberships.length ? "text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]" : "bg-palm text-white")}
        >
          {p.memberships.length ? "Add another role" : "Give access"}
        </button>
      )}
    </li>
  );

  return (
    <Screen>
      <Link href="/team" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> Orders
      </Link>
      <Title sub="Give each person their role here, or invite them with a link (they choose a password or use Google).">People</Title>
      <Link href="/team/invites" className="mb-2 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="plus" size={18} /> Invite someone (link or QR)
      </Link>
      {error && <p className="my-2 rounded-xl bg-coral-soft px-3 py-2.5 text-[14px] font-semibold text-coral">{error}</p>}
      {people === null && !error && <p className="text-mist">Loading…</p>}
      {waiting.length > 0 && (
        <>
          <SectionLabel>Waiting for access</SectionLabel>
          <ul>{waiting.map(card)}</ul>
        </>
      )}
      {active.length > 0 && (
        <>
          <SectionLabel>With access</SectionLabel>
          <ul>{active.map(card)}</ul>
        </>
      )}
      <p className="mt-4 text-[13.5px] text-mist">To add someone new: ask them to open marketbvi.vercel.app and tap Continue with Google. They appear here a moment later.</p>
    </Screen>
  );
}
