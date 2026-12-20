"use client";
// Invite with a QR code (admins): pick the place and role, show the QR on your phone, they scan and sign in.
import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Card, cx, Screen, Title } from "@/components/ui";
import { formatTimestamp } from "@/domain/dates";
import { BUYER_ORDER, ONE_PERSON_ROLES, ROLE_LABEL } from "@/domain/roles";
import { paySettings } from "@/domain/settings";
import type { Role } from "@/domain/types";
import { dataSource } from "@/lib/supabase";
import { useRepo } from "@/state/useRepo";

interface Invite {
  code: string;
  role: Role;
  propertyId: string | null;
  vendorId: string | null;
  label: string | null;
  phone?: string | null;
  expiresAt: string;
  maxUses: number;
  uses: number;
  revoked: boolean;
}

type Group = "property" | "vendor" | "none";
const WHO: { group: Group; label: string; first: Role }[] = [
  { group: "property", label: "A hotel or restaurant", first: "chef" },
  { group: "vendor", label: "A vendor", first: "vendor_admin" },
  { group: "none", label: "MarketBVI team", first: "driver" },
];
const ROLES: { role: Role; group: Group }[] = [
  ...(["chef", "bartender", "purchasing", "accounts", "owner", "receiver"] as Role[]).map((role) => ({ role, group: "property" as const })),
  { role: "vendor_admin", group: "vendor" },
  { role: "vendor_staff", group: "vendor" },
  { role: "driver", group: "none" },
  { role: "order_desk", group: "none" },
  { role: "account_manager", group: "none" },
];

const linkOf = (code: string) => `${typeof window !== "undefined" ? window.location.origin : "https://marketbvi.vercel.app"}/join/${code}`;

function Qr({ code }: { code: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(linkOf(code), { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#12343B", light: "#FFFFFF" } }).then(setSvg);
  }, [code]);
  return <div className="mx-auto w-full max-w-[300px] rounded-2xl bg-white p-3" aria-label={`QR code for ${linkOf(code)}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export default function Invites() {
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const [who, setWho] = useState<Group>("property");
  const [role, setRole] = useState<Role>("chef");
  const [place, setPlace] = useState("");
  const [label, setLabel] = useState("");
  const [phone, setPhone] = useState("");
  const [days, setDays] = useState(7);
  const [uses, setUses] = useState(1);
  const [shown, setShown] = useState<Invite | null>(null);
  const [list, setList] = useState<Invite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const group = ROLES.find((r) => r.role === role)!.group;
  const placeName = (i: Invite) => props.find((p) => p.id === i.propertyId)?.name ?? vendors.find((v) => v.id === i.vendorId)?.name ?? (i.role === "driver" ? "Driver's run" : "MarketBVI");

  const load = useCallback(async () => {
    const res = await fetch("/api/invites");
    const body = await res.json();
    if (res.ok) setList(body.invites);
    else setError(body.error);
  }, []);
  useEffect(() => {
    if (dataSource === "supabase") load();
  }, [load]);

  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>Invite with a QR code</Title>
        <Card className="text-mist">Invites work on the live app: you show a QR code, the person scans it, signs in with Google and gets their role.</Card>
      </Screen>
    );

  if (shown)
    return (
      <Screen>
        <button onClick={() => setShown(null)} className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
          <Icon name="back" size={20} /> Invites
        </button>
        <Title kicker={`${ROLE_LABEL[shown.role]} · ${placeName(shown)}${shown.label ? ` · ${shown.label}` : ""}`}>Scan to join MarketBVI</Title>
        {shown.phone && <p className="-mt-1 mb-2 text-[14px] text-mist">Order alerts will go to WhatsApp {shown.phone} as soon as they join.</p>}
        <Qr code={shown.code} />
        <p className="mt-3 text-center text-[14px] text-mist">
          Open the phone camera and point it at the code. Valid until {formatTimestamp(shown.expiresAt)}, {shown.maxUses - shown.uses} use{shown.maxUses - shown.uses === 1 ? "" : "s"} left.
        </p>
        <div className="mt-3 flex gap-2">
          <Button
            variant="secondary"
            onClick={async () => {
              await navigator.clipboard?.writeText(linkOf(shown.code)).catch(() => {});
              setCopied(true);
            }}
          >
            {copied ? "Link copied" : "Copy link"}
          </Button>
          <a className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]" href={`https://wa.me/?text=${encodeURIComponent(`Your MarketBVI invite (${ROLE_LABEL[shown.role]}, ${placeName(shown)}): ${linkOf(shown.code)}`)}`}>
            Send by WhatsApp
          </a>
        </div>
      </Screen>
    );

  return (
    <Screen>
      <Link href="/team/people" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> People and access
      </Link>
      <Title sub="Show the QR on your phone. They scan it, sign in with Google (or create an email and password if they have no Google) and get this role straight away. Admins are never added by invite.">Invite with a QR code</Title>
      <Card>
        <p className="text-[14px] font-semibold">Who are you inviting?</p>
        <div className="mt-1 grid gap-2">
          {WHO.map((w) => (
            <label key={w.group} className={cx("flex min-h-12 items-center gap-3 rounded-[14px] px-3", who === w.group ? "bg-sea ring-2 ring-palm" : "bg-sea/50")}>
              <input type="radio" name="who" checked={who === w.group} onChange={() => { setWho(w.group); setRole(w.first); setPlace(""); setDays(w.first === "vendor_admin" ? 90 : 7); }} className="size-5 accent-palm" />
              <span className="font-semibold">{w.label}</span>
            </label>
          ))}
        </div>
        <label className="mt-3 block text-[14px] font-semibold">
          Role
          <select value={role} onChange={(e) => { const r = e.target.value as Role; setRole(r); setDays(r === "vendor_admin" ? 90 : 7); }} className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal">
            {ROLES.filter((r) => r.group === who).map((r) => (
              <option key={r.role} value={r.role}>
                {ROLE_LABEL[r.role]}
                {BUYER_ORDER.includes(r.role) ? " (orders)" : ""}
                {r.role === "vendor_admin" ? " (everything)" : r.role === "vendor_staff" ? " (orders and drop-off only)" : ""}
              </option>
            ))}
          </select>
        </label>
        {group !== "none" && (
          <label className="mt-3 block text-[14px] font-semibold">
            {group === "property" ? "Hotel or restaurant" : "Vendor"}
            <select value={place} onChange={(e) => setPlace(e.target.value)} className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal">
              <option value="">Pick…</option>
              {(group === "property" ? props : vendors).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="mt-3 block text-[14px] font-semibold">
          Who it&rsquo;s for (optional)
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Chef Marco" className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal" />
        </label>
        <label className="mt-3 block text-[14px] font-semibold">
          Their WhatsApp for order alerts (optional)
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="+1 284 542 9196" className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal" />
          <span className="mt-1 block text-[13px] font-normal text-mist">Goes on their profile with WhatsApp alerts on as soon as they join. Then tap Send test in People and access.</span>
        </label>
        {group === "vendor" && (
          <p className="mt-3 rounded-xl bg-sand/60 px-3 py-2 text-[14px]">
            The QR only lets their people in. The vendor itself (days, drop point, minimum, {paySettings.bankDetailsRequired ? "bank, " : ""}price list) is set up in{" "}
            <Link href="/team/setup" className="font-semibold text-palm underline">Kitchens and vendors</Link>, where you can see if it&rsquo;s ready.
          </p>
        )}
        {role === "vendor_admin" ? (
          <div className="mt-3">
            <label className="block text-[14px] font-semibold">
              Link works for
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal">
                {[2, 7, 30, 90].map((d) => (
                  <option key={d} value={d}>
                    {d} days, until they sign in
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-2 text-[14px] text-mist">
              For 1 person: the vendor&rsquo;s manager. Once they&rsquo;ve signed in, their access stays for good, until you remove it in People and access.
            </p>
          </div>
        ) : ONE_PERSON_ROLES.includes(role) ? (
          <p className="mt-3 text-[14px] text-mist">
            {ROLE_LABEL[role]} sees money or every kitchen, so this invite is for 1 person and lasts 2 days. Show the QR to them only.
          </p>
        ) : (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="block text-[14px] font-semibold">
            Valid for
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal">
              {[1, 3, 7, 14, 30].map((d) => (
                <option key={d} value={d}>
                  {d} day{d === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[14px] font-semibold">
            People
            <select value={uses} onChange={(e) => setUses(Number(e.target.value))} className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal">
              {[1, 2, 3, 5, 10, 20].map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "1 person" : `Up to ${n}`}
                </option>
              ))}
            </select>
          </label>
        </div>
        )}
        {error && <p className="mt-2 font-semibold text-coral">{error}</p>}
        <Button
          size="big"
          disabled={group !== "none" && !place}
          onClick={async () => {
            setError(null);
            setCopied(false);
            const res = await fetch("/api/invites", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ role, propertyId: group === "property" ? place : undefined, vendorId: group === "vendor" ? place : undefined, label, phone, days, maxUses: ONE_PERSON_ROLES.includes(role) ? 1 : uses }),
            });
            const body = await res.json();
            if (!res.ok) return setError(body.error);
            setShown(body.invite);
            load();
          }}
        >
          Show QR code
        </Button>
      </Card>

      <h2 className="mt-6 text-xl font-bold">Invites</h2>
      {list.length === 0 && <p className="text-mist">None yet.</p>}
      <ul className="mt-2">
        {list.map((i) => {
          const usable = !i.revoked && i.uses < i.maxUses && new Date(i.expiresAt) > new Date();
          return (
            <li key={i.code} className="my-2 rounded-card bg-white p-4">
              <b className="block">
                {ROLE_LABEL[i.role]} · {placeName(i)}
              </b>
              <span className="text-[13.5px] text-mist">
                {i.label ? `${i.label} · ` : ""}
                {i.uses} of {i.maxUses} used · {i.revoked ? "cancelled" : new Date(i.expiresAt) < new Date() ? "expired" : `until ${formatTimestamp(i.expiresAt)}`}
              </span>
              {usable && (
                <div className="mt-2 flex gap-2">
                  <button onClick={() => { setCopied(false); setShown(i); }} className="min-h-11 rounded-xl px-3 font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                    Show QR
                  </button>
                  <button
                    onClick={async () => {
                      await fetch(`/api/invites?code=${i.code}`, { method: "DELETE" });
                      load();
                    }}
                    className="min-h-11 rounded-xl px-3 font-semibold text-coral"
                  >
                    Cancel invite
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}
