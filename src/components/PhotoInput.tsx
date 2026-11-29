"use client";
// Takes a photo with the phone camera and compresses it before it's stored
// (dummy data lives in the browser, so keep it small; the real app uploads ~300 KB to Supabase Storage).
import { useRef } from "react";

async function compress(file: File, maxSide = 640, quality = 0.6): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoInput({ value, onChange, label = "Add photo" }: { value?: string; onChange: (dataUrl: string | undefined) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-3">
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="Photo" className="h-14 w-14 rounded-lg object-cover" />
      ) : null}
      <button type="button" onClick={() => ref.current?.click()} className="min-h-11 rounded-xl border border-palm/25 bg-white px-3 text-sm font-semibold text-palm">
        📷 {value ? "Retake" : label}
      </button>
      {value && (
        <button type="button" onClick={() => onChange(undefined)} className="text-sm font-semibold text-coral">
          Remove
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) onChange(await compress(f));
          e.target.value = "";
        }}
      />
    </div>
  );
}
