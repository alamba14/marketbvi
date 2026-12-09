"use client";
// Texts sent (MarketBVI admins): every alert, who got it and whether it went. Test text to yourself.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Card, Pill, Screen, Title } from "@/components/ui";
import { formatTimestamp } from "@/domain/dates";
import { dataSource } from "@/lib/supabase";

interface Row {
  id: string;
  created_at: string;
  kind: string;
  name: string;
  phone: string;
  channel: string;
  body: string;
  status: "sent" | "failed" | "off";
  error: string | null;
}

export default function Alerts() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [configured, setConfigured] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/alerts");
    const body = await res.json();
    if (!res.ok) return setNote({ ok: false, text: body.error });
    setConfigured(body.configured);
    setRows(body.alerts);
  }, []);
  useEffect(() => {
    if (dataSource === "supabase") load();
  }, [load]);

  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>Texts</Title>
        <Card className="text-mist">The demo doesn&rsquo;t send texts. On the live app, this lists every alert and who got it.</Card>
      </Screen>
    );

  return (
    <Screen>
      <Link href="/team" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> Orders
      </Link>
      <Title sub="New orders, 7 pm and 9 pm reminders, changes, boxes on the way and at Gun Creek, check-in, credits, problems and pay day. Each once, never at night.">Texts</Title>
      <Card>
        <p className="font-semibold">{configured ? "Texts are on" : "Texts are not set up yet"}</p>
        <p className="mt-1 text-[14px] text-mist">
          {configured
            ? "Alerts go to everyone with a phone in People and access."
            : "Until the Twilio keys are added, alerts are only written here (marked Not sent), so you can check what people would get."}
        </p>
        {note && <p className={`mt-2 text-[14px] font-semibold ${note.ok ? "text-palm" : "text-coral"}`}>{note.text}</p>}
        <Button
          size="big"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setNote(null);
            const res = await fetch("/api/alerts", { method: "POST" });
            const body = await res.json();
            setBusy(false);
            setNote(res.ok ? { ok: true, text: body.message } : { ok: false, text: body.error });
            load();
          }}
        >
          {busy ? "Sending…" : "Send me a test text"}
        </Button>
      </Card>
      <WhatsAppTemplates />
      {rows === null && !note && <p className="mt-4 text-mist">Loading…</p>}
      {rows?.length === 0 && <p className="mt-4 text-mist">No texts yet.</p>}
      <ul className="mt-2">
        {rows?.map((r) => (
          <li key={r.id} className="my-2.5 rounded-card bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-[13.5px] text-mist">
                <b className="text-ink">{r.name}</b> · {r.phone} · {r.channel === "whatsapp" ? "WhatsApp" : "Text"}
                <span className="block">{formatTimestamp(new Date(r.created_at).toISOString())}</span>
              </span>
              <Pill tone={r.status === "sent" ? "palm" : r.status === "failed" ? "coral" : "grey"}>{r.status === "sent" ? "Sent" : r.status === "failed" ? "Failed" : "Not sent"}</Pill>
            </div>
            <p className="mt-2 text-[14.5px]">{r.body}</p>
            {r.error && <p className={`mt-1 text-[13px] ${r.status === "sent" ? "text-mist" : "text-coral"}`}>{r.error}</p>}
          </li>
        ))}
      </ul>
    </Screen>
  );
}

const STATUS: Record<string, { label: string; tone: "palm" | "mango" | "coral" | "grey" }> = {
  approved: { label: "Approved", tone: "palm" },
  pending: { label: "With Meta", tone: "mango" },
  created: { label: "Created", tone: "grey" },
  "not created": { label: "Not created", tone: "grey" },
  rejected: { label: "Rejected", tone: "coral" },
  paused: { label: "Paused", tone: "coral" },
  error: { label: "Not sent to Meta", tone: "coral" },
};

/** WhatsApp templates (9/12): Meta must approve one per alert before WhatsApp alerts can start a conversation. */
function WhatsAppTemplates() {
  const [list, setList] = useState<{ kind: string; name: string; status: string; reason: string | null }[] | null>(null);
  const [sender, setSender] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    fetch("/api/alerts/whatsapp")
      .then((r) => r.json())
      .then((b) => {
        if (b.templates) setList(b.templates);
        setSender(!!b.sender);
      })
      .catch(() => {});
  }, []);
  async function act(action: "setup" | "refresh") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/alerts/whatsapp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      const b = await res.json();
      if (!res.ok) return setMsg({ ok: false, text: b.error });
      setList(b.templates);
      setMsg(b.errors?.length ? { ok: false, text: b.errors.join(" · ") } : { ok: true, text: action === "setup"
              ? b.created
                ? `${b.created} template${b.created === 1 ? "" : "s"} sent to Meta. Approval takes minutes to a day.`
                : "All templates are already with Meta. Nothing new to send — tap Check approval later."
              : (() => {
                  const t: { status: string }[] = b.templates ?? [];
                  const n = (st: string) => t.filter((x) => x.status === st).length;
                  return `Checked with Meta: ${n("approved")} approved, ${n("pending")} still waiting${n("rejected") ? `, ${n("rejected")} rejected` : ""}.${n("pending") ? " The app keeps checking by itself every hour." : ""}`;
                })() });
    } catch {
      setMsg({ ok: false, text: "No connection to the server. Try again." });
    } finally {
      setBusy(false);
    }
  }
  const approved = list?.filter((t) => t.status === "approved").length ?? 0;
  const created = list?.some((t) => t.status !== "not created");
  return (
    <Card className="mt-3">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between text-left">
        <span>
          <span className="block font-semibold">WhatsApp</span>
          <span className="block text-[14px] text-mist">
            {!sender ? "No WhatsApp number in Vercel yet (TWILIO_WHATSAPP_FROM)." : `${approved} of ${list?.length ?? 12} messages approved by Meta.`}
          </span>
        </span>
        <Icon name="down" size={20} className={open ? "rotate-180" : ""} />
      </button>
      {open && (
        <div className="mt-2 text-[14px]">
          <p className="text-mist">
            WhatsApp only lets a business start a chat with messages Meta has approved. Until a message is approved, WhatsApp alerts are tried as plain
            messages (fine in Twilio&rsquo;s test sandbox), and if WhatsApp refuses, the same alert goes by text, so nobody misses it.
          </p>
          <ul className="mt-2 divide-y divide-line">
            {list?.map((t) => (
              <li key={t.kind} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[13px]">{t.name}</span>
                  <Pill tone={STATUS[t.status]?.tone ?? "grey"}>{STATUS[t.status]?.label ?? t.status}</Pill>
                </div>
                {t.reason && <p className="text-[13px] text-coral">{t.reason}</p>}
              </li>
            ))}
          </ul>
          {msg && <p className={`mt-2 font-semibold ${msg.ok ? "text-palm" : "text-coral"}`}>{msg.text}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => act("setup")}>
              {created ? "Send missing to Meta" : "Send to Meta"}
            </Button>
            <Button variant="ghost" disabled={busy || !created} onClick={() => act("refresh")}>
              Check approval
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
