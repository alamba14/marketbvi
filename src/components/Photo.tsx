"use client";
// Shows a photo whether it is a demo image kept in the row or a name in the private
// `photos` bucket (asks Storage for a link valid for an hour).
import { useEffect, useState } from "react";
import { isInlinePhoto, PHOTO_BUCKET } from "@/lib/photos";
import { supabaseBrowser } from "@/lib/supabase";

export function usePhotoUrl(value?: string): string | undefined {
  const [url, setUrl] = useState<string | undefined>(value && isInlinePhoto(value) ? value : undefined);
  useEffect(() => {
    if (!value) return setUrl(undefined);
    if (isInlinePhoto(value)) return setUrl(value);
    let live = true;
    supabaseBrowser()
      .then((s) => s.storage.from(PHOTO_BUCKET).createSignedUrl(value, 3600))
      .then(({ data }) => live && setUrl(data?.signedUrl));
    return () => {
      live = false;
    };
  }, [value]);
  return url;
}

export function Photo({ value, alt, className }: { value?: string; alt: string; className?: string }) {
  const url = usePhotoUrl(value);
  if (!value) return null;
  if (!url) return <div className={`${className ?? ""} animate-pulse bg-sea2`} aria-label="Loading photo" />;
  return <Zoomable url={url} alt={alt} className={className} />;
}

/** Tap a photo to see it full screen (credit evidence, hand-overs); tap again to close. */
function Zoomable({ url, alt, className }: { url: string; alt: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Open photo: ${alt}`} className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={alt} className={className} />
      </button>
      {open && (
        <button type="button" onClick={() => setOpen(false)} aria-label="Close photo" className="fixed inset-0 z-50 grid place-items-center bg-ink/90 p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={alt} className="max-h-full max-w-full rounded-xl object-contain" />
        </button>
      )}
    </>
  );
}
