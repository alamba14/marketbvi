"use client";
// Check-in with no signal (scope: the one flow that must work offline).
// 1. While there is signal, the order screen keeps a copy of what the check-in needs on the phone.
// 2. With no signal, the check-in is saved on the phone (photos too) in the outbox.
// 3. When signal is back, the outbox uploads the photos and sends the check-in, with the time it was done.
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getRepo, type CheckpointEntry } from "@/data/repo";
import type { CheckInInput } from "@/domain/delivery";
import type { Order, Product, Vendor, VendorOrder } from "@/domain/types";
import { isInlinePhoto, newPhotoName, PHOTO_BUCKET } from "@/lib/photos";
import { activeSource, inTour, supabaseBrowser } from "@/lib/supabase";

/** True when a failed call means "no signal" rather than "the server said no". */
export function isNoSignal(e: unknown): boolean {
  return (typeof navigator !== "undefined" && navigator.onLine === false) || e instanceof TypeError;
}

// ---- 1. What the check-in screen needs, kept on the phone ----
export interface CheckInCopy {
  data: { order: Order; vendorOrders: VendorOrder[] };
  vendor?: Vendor;
  products: Product[];
  savedAt: string;
}
// The walkthrough's example deliveries keep their own copies, so they never touch a real delivery's copy.
const copyKey = (voId: string) => (inTour() ? `mbvi:tour:checkin:${voId}` : `mbvi:checkin:${voId}`);

export function keepCheckInCopy(data: CheckInCopy["data"], vendors: Vendor[], products: Product[]) {
  try {
    for (const vo of data.vendorOrders) {
      if (vo.checkIn || vo.status === "removed") {
        localStorage.removeItem(copyKey(vo.id));
        continue;
      }
      const ids = new Set(vo.lines.flatMap((l) => [l.productId, l.change?.kind === "swap" ? l.change.productId : ""]));
      const copy: CheckInCopy = { data, vendor: vendors.find((v) => v.id === vo.vendorId), products: products.filter((p) => ids.has(p.id)), savedAt: new Date().toISOString() };
      localStorage.setItem(copyKey(vo.id), JSON.stringify(copy));
    }
  } catch {
    /* storage full or blocked: check-in still works with signal */
  }
}

/** Every delivery kept on this phone for check-in (any order of the kitchen), for "check in … next" with no signal. */
export function listCheckInCopies(): { voId: string; orderId: string; vendorName: string; vo: CheckInCopy["data"]["vendorOrders"][number] }[] {
  const out: { voId: string; orderId: string; vendorName: string; vo: CheckInCopy["data"]["vendorOrders"][number] }[] = [];
  try {
    const prefix = copyKey("");
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(prefix)) continue;
      const voId = k.slice(prefix.length);
      const copy = JSON.parse(localStorage.getItem(k) ?? "null") as CheckInCopy | null;
      const vo = copy?.data.vendorOrders.find((v) => v.id === voId);
      if (copy && vo) out.push({ voId, orderId: vo.orderId, vendorName: copy.vendor?.name ?? "the next vendor", vo });
    }
  } catch {
    /* storage blocked */
  }
  return out;
}

export function readCheckInCopy(voId: string): CheckInCopy | null {
  try {
    const raw = localStorage.getItem(copyKey(voId));
    return raw ? (JSON.parse(raw) as CheckInCopy) : null;
  } catch {
    return null;
  }
}

/** Ask the service worker to keep the check-in screens, so they open with no signal. */
export function keepScreens(urls: string[]) {
  if (typeof navigator === "undefined" || !navigator.serviceWorker?.controller || !urls.length) return;
  navigator.serviceWorker.controller.postMessage({ type: "keep", urls });
}

// ---- 2. The outbox ----
export interface Waiting {
  voId: string;
  orderId: string;
  propertyId: string;
  vendorName: string;
  input: CheckInInput; // photos may still be images ("data:…") until sent
  who: string;
  savedAt: string;
  failed?: string; // the server refused it: shown to the kitchen, not retried
}

export const useOutbox = create<{ items: Waiting[]; sending: boolean }>()(
  persist(() => ({ items: [] as Waiting[], sending: false as boolean }), { name: "mbvi-outbox", partialize: (s) => ({ items: s.items }) }),
);

export function saveForLater(w: Omit<Waiting, "savedAt">) {
  if (inTour()) return; // example data is never queued with the real check-ins
  const savedAt = new Date().toISOString();
  useOutbox.setState((s) => ({ items: [...s.items.filter((i) => i.voId !== w.voId), { ...w, input: { ...w.input, offlineAt: savedAt }, savedAt }] }));
}

export function dropWaiting(voId: string) {
  useOutbox.setState((s) => ({ items: s.items.filter((i) => i.voId !== voId) }));
}

export async function uploadInline(photo: string): Promise<string> {
  if (!isInlinePhoto(photo) || activeSource() === "mock") return photo;
  const blob = await (await fetch(photo)).blob();
  const name = newPhotoName(new Date(), crypto.randomUUID());
  const { error } = await (await supabaseBrowser()).storage.from(PHOTO_BUCKET).upload(name, blob, { contentType: "image/jpeg" });
  if (error) throw new TypeError(error.message); // treat as no signal: try again later
  return name;
}

// ---- Hand-overs and counts saved with no signal (driver at Gun Creek) ----
export interface WaitingCounts {
  id: string;
  label: string; // "Saba Rock hand-over"
  entries: CheckpointEntry[]; // photos may still be images until sent
  who: string;
  savedAt: string;
  failed?: string;
}
export const useCountsOutbox = create<{ items: WaitingCounts[] }>()(persist(() => ({ items: [] as WaitingCounts[] }), { name: "mbvi-outbox-counts" }));

export function saveCountsForLater(w: Omit<WaitingCounts, "savedAt" | "id">) {
  if (inTour()) return;
  useCountsOutbox.setState((s) => ({ items: [...s.items, { ...w, id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, savedAt: new Date().toISOString() }] }));
}

async function sendCounts(): Promise<void> {
  for (const item of useCountsOutbox.getState().items.filter((i) => !i.failed)) {
    try {
      const entries: CheckpointEntry[] = [];
      for (const e of item.entries) entries.push(e.photo ? { ...e, photo: await uploadInline(e.photo) } : e);
      useCountsOutbox.setState((s) => ({ items: s.items.map((i) => (i.id === item.id ? { ...i, entries } : i)) }));
      await getRepo().recordCheckpoints(entries, { who: item.who });
      useCountsOutbox.setState((s) => ({ items: s.items.filter((i) => i.id !== item.id) }));
    } catch (e) {
      if (isNoSignal(e)) return;
      const failed = e instanceof Error ? e.message : "Couldn't send";
      useCountsOutbox.setState((s) => ({ items: s.items.map((i) => (i.id === item.id ? { ...i, failed } : i)) }));
    }
  }
}

/** Send everything waiting. Stops at the first "no signal"; a refusal is kept with its reason. */
/** Never while the walkthrough runs: its screens use example data, and the real check-ins waiting on this phone
 *  must go to the live app, not into the example. */
export async function sendWaiting(): Promise<void> {
  if (inTour()) return;
  await sendCounts();
  const { items, sending } = useOutbox.getState();
  if (sending || !items.some((i) => !i.failed)) return;
  useOutbox.setState({ sending: true });
  try {
    for (const item of items.filter((i) => !i.failed)) {
      try {
        const lines: CheckInInput["lines"] = [];
        for (const l of item.input.lines) lines.push(l.photo ? { ...l, photo: await uploadInline(l.photo) } : l);
        // Keep uploaded names, so a retry doesn't upload the same photo twice.
        useOutbox.setState((s) => ({ items: s.items.map((i) => (i.voId === item.voId ? { ...i, input: { ...i.input, lines } } : i)) }));
        await getRepo().checkIn(item.propertyId, item.voId, { ...item.input, lines }, { who: item.who });
        dropWaiting(item.voId);
      } catch (e) {
        if (isNoSignal(e)) return;
        // Already checked in (an earlier send got through, or someone else did it): that's done, not failed.
        const vo = await getRepo()
          .getOrder(item.propertyId, item.orderId)
          .then((d) => d?.vendorOrders.find((v) => v.id === item.voId))
          .catch(() => undefined);
        if (vo?.checkIn) {
          dropWaiting(item.voId);
          continue;
        }
        const failed = e instanceof Error ? e.message : "Couldn't send";
        useOutbox.setState((s) => ({ items: s.items.map((i) => (i.voId === item.voId ? { ...i, failed } : i)) }));
      }
    }
  } finally {
    useOutbox.setState({ sending: false });
  }
}
