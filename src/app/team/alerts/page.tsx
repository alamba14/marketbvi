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
            {r.error && <p className="mt-1 text-[13px] text-coral">{r.error}</p>}
          </li>
        ))}
      </ul>
    </Screen>
  );
}
