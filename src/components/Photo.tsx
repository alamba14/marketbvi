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
      .storage.from(PHOTO_BUCKET)
      .createSignedUrl(value, 3600)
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
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />;
}
