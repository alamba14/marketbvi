"use client";
// A hand-over task covering several vendor orders at once (a sailing, a barge,
// a Spanish Town pickup, a Gun Creek hand-over): one counter per drop,
// pre-filled with the count from the previous step; a changed count goes to Problems.
import { useState, type ReactNode } from "react";
import { getRepo, type Actor, type CheckpointEntry } from "@/data/repo";
import type { VendorOrder } from "@/domain/types";
import { BigCounter } from "./BigCounter";
import { PhotoInput } from "./PhotoInput";
import { isInlinePhoto } from "@/lib/photos";
import { activeSource } from "@/lib/supabase";
import { isNoSignal, saveCountsForLater, uploadInline } from "@/state/offlineCheckIn";
import { Button, Card, Pill, cx } from "./ui";

export interface CountItem {
  vo: VendorOrder;
  title: string;
  subtitle?: string;
  /** Count from the previous step (pre-filled). */
  start: number;
}

export function CountTask({
  heading, when, items, stage, actor, button, needReceiver, needPhoto, receiverPlaceholder, extra, done, tone = "mango", bare, onSaved,
}: {
  /** Inside a task card: no card, no heading. */
  bare?: boolean;
  onSaved?: (mismatches: number) => void;
  heading: string;
  when: string;
  items: CountItem[];
  stage: CheckpointEntry["stage"];
  actor: Actor;
  button: string;
  needReceiver?: boolean;
  needPhoto?: boolean;
  receiverPlaceholder?: string;
  extra?: ReactNode;
  done?: ReactNode;
  tone?: "mango" | "coral" | "grey";
}) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [receiver, setReceiver] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  if (!items.length) {
    // Keep the result of the last save on screen ("Saved…", "1 count off…", "saved on this phone").
    if (!done && !result) return null;
    return (
      <Card className="mt-3">
        {result && <p className={cx("font-semibold", result.startsWith("Saved") ? "text-palm" : "text-coral")}>{result}</p>}
        {done}
      </Card>
    );
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      if (needReceiver && !receiver.trim()) throw new Error("Who took the boxes?");
      if (needPhoto && !photo) throw new Error("Take a photo of the hand-over");
      const entries = items.map((i) => ({ vendorOrderId: i.vo.id, stage, count: counts[i.vo.id] ?? i.start, receiver: needReceiver ? receiver : undefined, photo }));
      // A photo taken with no signal is still on the phone: upload it first; if there's still no signal,
      // keep the whole hand-over on the phone and send it when signal is back.
      let toSend = entries;
      if (photo && isInlinePhoto(photo) && activeSource() !== "mock") {
        try {
          const name = await uploadInline(photo);
          toSend = entries.map((e) => ({ ...e, photo: name }));
        } catch {
          saveCountsForLater({ label: heading, entries, who: actor.who });
          setResult("No signal: saved on this phone. It sends by itself when signal is back.");
          setCounts({});
          setReceiver("");
          setPhoto(undefined);
          return;
        }
      }
      const r = await getRepo().recordCheckpoints(toSend, actor);
      setResult(r.mismatches ? `${r.mismatches} count${r.mismatches === 1 ? "" : "s"} off — the order desk has been told. Check with the dock staff before you leave.` : "Saved. All counts match.");
      onSaved?.(r.mismatches);
      setCounts({});
      setReceiver("");
      setPhoto(undefined);
    } catch (e) {
      if (isNoSignal(e) && activeSource() !== "mock") {
        saveCountsForLater({ label: heading, entries: items.map((i) => ({ vendorOrderId: i.vo.id, stage, count: counts[i.vo.id] ?? i.start, receiver: needReceiver ? receiver : undefined, photo })), who: actor.who });
        setResult("No signal: saved on this phone. It sends by itself when signal is back.");
        setCounts({});
        setReceiver("");
        setPhoto(undefined);
      } else setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  const Wrap = bare ? "div" : Card;
  return (
    <Wrap className={bare ? "mt-2" : "mt-3"}>
      {!bare && (
        <div className="flex flex-col-reverse items-start gap-1.5">
          <h3 className="font-display text-lg font-bold">{heading}</h3>
          <Pill tone={tone}>{when}</Pill>
        </div>
      )}
      {extra}
      <ul className="mt-2 divide-y divide-line">
        {items.map((i) => {
          const v = counts[i.vo.id] ?? i.start;
          return (
            <li key={i.vo.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-semibold">{i.title}</p>
                {i.subtitle && <p className="text-sm text-mist">{i.subtitle}</p>}
                <p className={cx("text-xs", i.vo.boxesPacked != null && v !== i.vo.boxesPacked ? "font-semibold text-coral" : "text-mist")}>
                  {i.vo.boxesPacked == null ? `Not counted yet (estimate ${i.vo.shipment.estBoxes}): count them now` : `Packed ${i.vo.boxesPacked} · last count ${i.start}`}
                </p>
              </div>
              <BigCounter value={v} onChange={(n) => setCounts((c) => ({ ...c, [i.vo.id]: n }))} />
            </li>
          );
        })}
      </ul>
      {needReceiver && (
        <input
          value={receiver}
          onChange={(e) => setReceiver(e.target.value)}
          placeholder={receiverPlaceholder ?? "Handed to (name)"}
          className="mt-2 h-12 w-full rounded-[14px] bg-sea px-3.5 outline-mango text-[16px] outline-none outline-mango"
        />
      )}
      {needPhoto && (
        <div className="mt-2">
          <PhotoInput
            keepOffline
            value={photo}
            onChange={(p) => {
              setPhoto(p);
              if (p) setError(null);
            }}
            label="Photo of the hand-over"
          />
        </div>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-coral">{error}</p>}
      {result && <p className="mt-2 text-sm font-semibold text-palm">{result}</p>}
      <Button full className="mt-3" disabled={saving} onClick={save}>
        {saving ? "Saving…" : button}
      </Button>
    </Wrap>
  );
}
