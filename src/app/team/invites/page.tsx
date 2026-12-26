"use client";
// Invite someone (admins): fill in who they are (place, role, name, email, WhatsApp), then send them the link by
// WhatsApp or email, or show the QR. They open it, choose a password (or tap Google) and they're in (founder 26/12).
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
  email?: string | null;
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

/** The message that goes with the link: what it's for and the one thing to do. */
function inviteMessage(i: Invite, place: string): string {
  const hi = i.label ? `Hi ${i.label}, here's` : "Here's";
  const what = `${hi} your MarketBVI login for ${place} (${ROLE_LABEL[i.role]}).`;
  const how = !i.email
    ? "Open this link to join:"
    : /@(gmail|googlemail)\.com$/i.test(i.email)
      ? `Open this link and continue with Google (${i.email}):`
      : `Open this link and choose a password. Your login is ${i.email}:`;
  return `${what} ${how} ${linkOf(i.code)}`;
}
/** +12845429196 → +1 284 542 9196 (BVI and US numbers); others as they are. */
const showPhone = (p: string) => (/^\+1\d{10}$/.test(p) ? `+1 ${p.slice(2, 5)} ${p.slice(5, 8)} ${p.slice(8)}` : p);
const waTo = (phone?: string | null) => `https://wa.me/${phone ? phone.replace(/\D/g, "") : ""}`;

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
  const [email, setEmail] = useState("");
  const [showQr, setShowQr] = useState(false);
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
        <Title>Invite someone</Title>
        <Card className="text-mist">Invites work on the live app: you fill in who they are and send them a link (or show a QR code). They open it, choose a password or tap Google, and get their role.</Card>
      </Screen>
    );

  if (shown) {
    const place = placeName(shown);
    const msg = inviteMessage(shown, place);
    return (
      <Screen>
        <button onClick={() => setShown(null)} className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
          <Icon name="back" size={20} /> Invites
        </button>
        <Title kicker={`${ROLE_LABEL[shown.role]} · ${place}`}>{shown.label ? `Send ${shown.label} their invite` : "Send the invite"}</Title>
        <Card>
          <p className="text-[13px] font-semibold text-mist">They&rsquo;ll get</p>
          <p className="mt-1 text-[15px] break-words">{msg}</p>
        </Card>
        <p className="mt-2 text-[14px] text-mist">
          {shown.email ? "Their name and email are filled in: they only choose a password. " : ""}
          {shown.phone ? `Order alerts go to WhatsApp ${showPhone(shown.phone)} as soon as they join. ` : ""}
          Works until {formatTimestamp(shown.expiresAt)}{shown.maxUses > 1 ? `, for ${shown.maxUses - shown.uses} people` : ", for 1 person"}.
        </p>
        <a
          href={`${waTo(shown.phone)}?text=${encodeURIComponent(msg)}`}
          target="_blank"
          rel="noreferrer"
          className="mt-4 flex min-h-14 w-full items-center justify-center rounded-2xl bg-palm text-[17px] font-semibold text-white"
        >
          {shown.phone ? `Send by WhatsApp to ${showPhone(shown.phone)}` : "Send by WhatsApp"}
        </a>
        <div className="mt-2 flex gap-2">
          {shown.email && (
            <a
              href={`mailto:${shown.email}?subject=${encodeURIComponent(`Your MarketBVI login · ${place}`)}&body=${encodeURIComponent(msg)}`}
              className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]"
            >
              Send by email
            </a>
          )}
          <Button
            variant="secondary"
            onClick={async () => {
              await navigator.clipboard?.writeText(msg).catch(() => {});
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy message"}
          </Button>
        </div>
        <button onClick={() => setShowQr(!showQr)} className="mt-4 min-h-11 w-full text-center font-semibold text-palm">
          {showQr ? "Hide the QR code" : "With them? Show the QR code"}
        </button>
        {showQr && (
          <>
            <Qr code={shown.code} />
            <p className="mt-2 text-center text-[14px] text-mist">They open the phone camera and point it at the code.</p>
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <Link href="/team/people" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> People and access
      </Link>
      <Title sub="Fill in who they are, then send them the link. They open it, choose a password (or tap Google) and they're in with this role. Admins are never added by invite.">Invite someone</Title>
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
          Their name
          <input value={label} onChange={(e) => setLabel(e.target.value)} autoComplete="off" placeholder="e.g. Tony" className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal" />
        </label>
        <label className="mt-3 block text-[14px] font-semibold">
          Their email
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" autoComplete="off" placeholder="tony@seaworldpr.com" className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal" />
          <span className="mt-1 block text-[13px] font-normal text-mist">Their login. With it, the link opens ready: they only choose a password (Gmail: one tap on Google).</span>
        </label>
        <label className="mt-3 block text-[14px] font-semibold">
          Their WhatsApp
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="+1 284 542 9196" className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal" />
          <span className="mt-1 block text-[13px] font-normal text-mist">You send the link there, and their order alerts go there once they join.</span>
        </label>
        {group === "vendor" && (
          <p className="mt-3 rounded-xl bg-sand/60 px-3 py-2 text-[14px]">
            The invite only lets their people in. The vendor itself (days, drop point, minimum, {paySettings.bankDetailsRequired ? "bank, " : ""}price list) is set up in{" "}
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
        ) : email.trim() ? (
          <label className="mt-3 block text-[14px] font-semibold">
            Link works for
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-1 min-h-12 w-full rounded-[14px] bg-sea px-3 font-normal">
              {[1, 3, 7, 14, 30].map((d) => (
                <option key={d} value={d}>
                  {d} day{d === 1 ? "" : "s"}, until they join
                </option>
              ))}
            </select>
          </label>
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
              body: JSON.stringify({ role, propertyId: group === "property" ? place : undefined, vendorId: group === "vendor" ? place : undefined, label, phone, email, days, maxUses: ONE_PERSON_ROLES.includes(role) || email.trim() ? 1 : uses }),
            });
            const body = await res.json();
            if (!res.ok) return setError(body.error);
            setShowQr(false);
            setShown(body.invite);
            setLabel("");
            setEmail("");
            setPhone("");
            load();
          }}
        >
          Create invite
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
                {i.email ? `${i.email} · ` : ""}
                {i.uses} of {i.maxUses} used · {i.revoked ? "cancelled" : new Date(i.expiresAt) < new Date() ? "expired" : `until ${formatTimestamp(i.expiresAt)}`}
              </span>
              {usable && (
                <div className="mt-2 flex gap-2">
                  <button onClick={() => { setCopied(false); setShowQr(false); setShown(i); }} className="min-h-11 rounded-xl px-3 font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
                    Send again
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
