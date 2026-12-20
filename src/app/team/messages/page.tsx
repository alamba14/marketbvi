"use client";
// Messages (founder, 20/12): replies to the alert number by WhatsApp or text, one conversation per person.
// The order desk reads them and answers from the same number. WhatsApp only allows a free answer within
// 24 hours of the person's last message; after that the screen offers a call.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Card, Empty, Pill, Screen, Title } from "@/components/ui";
import { formatTimestamp } from "@/domain/dates";
import type { Conversation, InboxChannel, InboxMessage } from "@/domain/inbox";
import { inboxSettings } from "@/domain/settings";
import { dataSource } from "@/lib/supabase";

const channelLabel = (c: InboxChannel) => (c === "whatsapp" ? "WhatsApp" : "Text");

export default function Messages() {
  const [open, setOpen] = useState<string | null>(null);
  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>Messages</Title>
        <Card className="text-mist">The demo has no messages. On the live app, replies to MarketBVI&rsquo;s WhatsApp and text alerts arrive here, and the order desk answers them.</Card>
      </Screen>
    );
  return open ? <Thread phone={open} onBack={() => setOpen(null)} /> : <Inbox onOpen={setOpen} />;
}

function Inbox({ onOpen }: { onOpen: (phone: string) => void }) {
  const [list, setList] = useState<Conversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/messages");
      const b = await res.json();
      if (!res.ok) return setError(b.error);
      setError(null);
      setList(b.conversations);
    } catch {
      setError("No connection. Trying again…");
    }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <Screen>
      <Title sub="Replies to MarketBVI's WhatsApp and text alerts. Unread first. Answers go from the same number.">Messages</Title>
      {error && <p className="mt-2 font-semibold text-coral">{error}</p>}
      {list === null && !error && <p className="mt-4 text-mist">Loading…</p>}
      {list?.length === 0 && (
        <Empty title="No messages yet" icon={<Icon name="chat" size={28} />}>
          When a kitchen, vendor or driver answers an alert, it shows here.
        </Empty>
      )}
      <ul className="mt-2">
        {list?.map((c) => (
          <li key={c.phone}>
            <button onClick={() => onOpen(c.phone)} className="my-2 block w-full rounded-card bg-white p-4 text-left">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <b className="block truncate">{c.name ?? c.phone}</b>
                  <span className="block text-[13px] text-mist">
                    {c.name ? `${c.phone} · ` : ""}
                    {channelLabel(c.channel)} · {formatTimestamp(c.last.createdAt)}
                  </span>
                </span>
                {c.unread > 0 ? <Pill tone="coral">{c.unread} new</Pill> : !c.canReply && c.channel === "whatsapp" ? <Pill>Closed</Pill> : null}
              </div>
              <p className={`mt-1.5 line-clamp-2 text-[14.5px] ${c.unread ? "font-semibold" : "text-ink/80"}`}>
                {c.last.direction === "out" && <span className="text-mist">{c.last.sentByName ?? "MarketBVI"}: </span>}
                {c.last.body || (c.last.media.length ? "📎 Photo or file" : "")}
              </p>
            </button>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

interface ThreadData {
  messages: InboxMessage[];
  channel: InboxChannel;
  canReply: boolean;
  windowEndsAt: string | null;
}

function Thread({ phone, onBack }: { phone: string; onBack: () => void }) {
  const [data, setData] = useState<ThreadData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/messages?phone=${encodeURIComponent(phone)}`);
      const b = await res.json();
      if (!res.ok) return setError(b.error);
      setData(b);
    } catch {
      setError("No connection. Trying again…");
    }
  }, [phone]);
  useEffect(() => {
    load();
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [data?.messages.length]);

  const name = data?.messages.find((m) => m.direction === "in" && m.name)?.name ?? data?.messages.find((m) => m.name)?.name ?? null;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, text }) });
      const b = await res.json();
      if (!res.ok) setError(b.error);
      else setText("");
      await load();
    } catch {
      setError("No connection. Your answer wasn't sent.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <button onClick={onBack} className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> Messages
      </button>
      <Title size="md" sub={`${name ? `${phone} · ` : ""}${data ? channelLabel(data.channel) : ""}`} right={
        <a href={`tel:${phone}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
          <Icon name="phone" size={18} /> Call
        </a>
      }>
        {name ?? phone}
      </Title>
      {data === null && !error && <p className="mt-4 text-mist">Loading…</p>}
      <ul className="mt-2 space-y-2.5 pb-4">
        {data?.messages.map((m) => (
          <li key={m.id} className={m.direction === "in" ? "mr-8" : "ml-8"}>
            {m.inReplyTo && (
              <div className="mb-1 rounded-xl bg-sand/70 px-3 py-2 text-[13px] text-ink/80">
                <span className="font-semibold">Answering our alert:</span> <span className="line-clamp-2">{m.inReplyTo.body}</span>
                {m.inReplyTo.orderId && (
                  <Link href={`/team/answer/${m.inReplyTo.orderId}`} className="mt-0.5 inline-flex min-h-8 items-center font-semibold text-palm underline underline-offset-[3px]">
                    Open order {m.inReplyTo.orderId}
                  </Link>
                )}
              </div>
            )}
            <div className={`rounded-2xl px-3.5 py-2.5 ${m.direction === "in" ? "bg-white" : m.status === "failed" ? "bg-coral-soft" : "bg-palm-soft"}`}>
              {m.body && <p className="text-[15px] whitespace-pre-wrap">{m.body}</p>}
              {m.media.map((f, i) => (
                <a key={i} href={`/api/messages/media?id=${m.id}&n=${i}`} target="_blank" rel="noreferrer" className="mt-1.5 block">
                  {f.type.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/messages/media?id=${m.id}&n=${i}`} alt="Photo they sent" className="max-h-64 rounded-xl" />
                  ) : (
                    <span className="inline-flex min-h-11 items-center gap-1 font-semibold text-palm underline underline-offset-[3px]">📎 Open the file they sent</span>
                  )}
                </a>
              ))}
              <p className="mt-1 text-[12px] text-mist">
                {m.direction === "out" ? `${m.sentByName ?? "MarketBVI"} · ` : ""}
                {formatTimestamp(m.createdAt)}
                {m.status === "failed" && <span className="font-semibold text-coral"> · Not sent{m.error ? `: ${m.error}` : ""}</span>}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <div ref={end} />
      {error && <p className="mb-2 font-semibold text-coral">{error}</p>}
      {data &&
        (data.canReply ? (
          <Card className="mb-4">
            <label className="block text-[14px] font-semibold" htmlFor="answer">
              Answer by {channelLabel(data.channel)}
            </label>
            <textarea
              id="answer"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={inboxSettings.maxReplyLength}
              rows={3}
              className="mt-1.5 w-full rounded-xl border border-line bg-white p-3 text-[16px]"
              placeholder="Write your answer"
            />
            {data.windowEndsAt && <p className="text-[13px] text-mist">WhatsApp lets us answer until {formatTimestamp(data.windowEndsAt)}.</p>}
            <Button size="big" disabled={busy || !text.trim()} onClick={send}>
              {busy ? "Sending…" : "Send answer"}
            </Button>
          </Card>
        ) : (
          <Card className="mb-4">
            <p className="font-semibold">WhatsApp closed this chat</p>
            <p className="mt-1 text-[14px] text-mist">It&rsquo;s more than 24 hours since their last message, so WhatsApp won&rsquo;t deliver a free answer. Call them, or answer when they write again.</p>
            <a href={`tel:${phone}`} className="mt-3 flex min-h-14 w-full items-center justify-center rounded-[18px] bg-palm text-[17px] font-semibold text-white">
              Call {name ?? phone}
            </a>
          </Card>
        ))}
    </Screen>
  );
}
