"use client";
// Sends check-ins saved with no signal as soon as there is signal, and tells the kitchen what's waiting.
import Link from "next/link";
import { useEffect } from "react";
import { sendWaiting, useOutbox } from "@/state/offlineCheckIn";
import { useHydrated } from "@/state/stores";

export function OutboxSync() {
  const hydrated = useHydrated();
  const count = useOutbox((s) => s.items.filter((i) => !i.failed).length);
  useEffect(() => {
    if (!hydrated) return;
    sendWaiting();
    const again = () => sendWaiting();
    window.addEventListener("online", again);
    window.addEventListener("focus", again);
    const t = count ? setInterval(again, 30_000) : null;
    return () => {
      window.removeEventListener("online", again);
      window.removeEventListener("focus", again);
      if (t) clearInterval(t);
    };
  }, [hydrated, count]);
  return null;
}

export function OutboxBanner() {
  const hydrated = useHydrated();
  const { items, sending } = useOutbox();
  if (!hydrated || !items.length) return null;
  const failed = items.filter((i) => i.failed);
  const waiting = items.filter((i) => !i.failed);
  return (
    <div className="mx-auto mt-2 w-full max-w-md px-5">
      {waiting.length > 0 && (
        <div className="flex items-center gap-3 rounded-2xl bg-sand px-4 py-3 text-[14.5px]">
          <span className="flex-1">
            <b>
              {waiting.length} check-in{waiting.length === 1 ? "" : "s"} saved on this phone
            </b>
            <span className="block text-[13.5px] text-mist">{sending ? "Sending now…" : "Sends by itself when there is signal."}</span>
          </span>
          {!sending && (
            <button onClick={() => sendWaiting()} className="min-h-11 rounded-xl bg-white px-3 font-semibold text-palm">
              Send now
            </button>
          )}
        </div>
      )}
      {failed.map((f) => (
        <Link key={f.voId} href={`/buyer/orders/${f.orderId}/check-in/${f.voId}`} className="mt-2 block rounded-2xl bg-white px-4 py-3 text-[14.5px] text-coral">
          <b>Check-in of {f.vendorName} wasn&rsquo;t accepted.</b> Tap to see why.
        </Link>
      ))}
    </div>
  );
}
