"use client";
// Takes a photo with the phone camera and compresses it on the phone.
// Demo: kept small inside the row. Real app: uploaded to the private `photos` bucket
// (about 150–300 KB), and the row keeps only the photo's name.
import { useRef, useState } from "react";
import { Photo } from "@/components/Photo";
import { newPhotoName, PHOTO_BUCKET } from "@/lib/photos";
import { activeSource, supabaseBrowser } from "@/lib/supabase";

function toCanvas(img: HTMLImageElement, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function load(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

async function store(file: File, keepOffline: boolean): Promise<string> {
  const img = await load(file);
  if (activeSource() === "mock") return toCanvas(img, 640).toDataURL("image/jpeg", 0.6);
  // No signal (check-in only): keep a smaller copy on the phone; the outbox uploads it later.
  const onPhone = () => toCanvas(img, 960).toDataURL("image/jpeg", 0.6);
  if (keepOffline && navigator.onLine === false) return onPhone();
  const blob = await new Promise<Blob>((res, rej) => toCanvas(img, 1280).toBlob((b) => (b ? res(b) : rej(new Error("no image"))), "image/jpeg", 0.72));
  const name = newPhotoName(new Date(), crypto.randomUUID());
  try {
    const { error } = await (await supabaseBrowser()).storage.from(PHOTO_BUCKET).upload(name, blob, { contentType: "image/jpeg" });
    if (error) throw error;
  } catch (e) {
    if (keepOffline) return onPhone();
    throw e;
  }
  return name;
}

export function PhotoInput({ value, onChange, label = "Add photo", keepOffline = false }: { value?: string; onChange: (photo: string | undefined) => void; label?: string; keepOffline?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div>
      <div className="flex items-center gap-3">
        <Photo value={value} alt="Photo" className="h-14 w-14 rounded-lg object-cover" />
        <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="min-h-11 rounded-2xl bg-white px-3 text-sm font-semibold text-palm disabled:opacity-60">
          📷 {busy ? "Saving photo…" : value ? "Retake" : label}
        </button>
        {value && !busy && (
          <button type="button" onClick={() => onChange(undefined)} className="min-h-11 px-2 text-sm font-semibold text-coral">
            Remove
          </button>
        )}
      </div>
      {failed && <p className="mt-1 text-sm text-coral">The photo didn&rsquo;t save. Check the signal and try again.</p>}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          setFailed(false);
          try {
            onChange(await store(f, keepOffline));
          } catch {
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
