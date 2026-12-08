"use client";
// Photos by name (admins): the 5-minute job searches Open Food Facts by product name and suggests a photo when
// brand, name and size agree. Nothing shows in the app until someone here says it's the right photo.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Card, Screen, Title } from "@/components/ui";
import type { Suggestion } from "@/server/photoSuggest";
import { dataSource } from "@/lib/supabase";

interface Data {
  open: Suggestion[];
  counts: { open: number; yes: number; no: number; searched: number };
}

export default function PhotoReview() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/photos");
      const body = await res.json().catch(() => ({ error: `The server didn't answer properly (${res.status}).` }));
      if (!res.ok) return setError(body.error ?? "Couldn't load the suggestions.");
      setError(null);
      setData(body);
    } catch {
      setError("No connection to the server. Check the signal and try again.");
    }
  }, []);

  useEffect(() => {
    if (dataSource === "supabase") void load();
  }, [load]);

  async function answer(s: Suggestion, right: boolean) {
    setBusy(s.productId);
    try {
      const res = await fetch("/api/photos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId: s.productId, right }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setError(body.error ?? "Couldn't save. Try again in a minute.");
      else setError(null);
      setData((d) => (d ? { ...d, open: d.open.filter((x) => x.productId !== s.productId), counts: { ...d.counts, open: d.counts.open - 1, [right ? "yes" : "no"]: d.counts[right ? "yes" : "no"] + 1 } } : d));
    } catch {
      setError("No connection to the server. Check the signal and try again.");
    } finally {
      setBusy(null);
    }
  }

  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>Product photos</Title>
        <Card className="text-mist">On the live app, admins check photos found by product name here.</Card>
      </Screen>
    );

  const c = data?.counts;
  return (
    <Screen>
      <Link href="/team" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> Orders
      </Link>
      <Title sub={c ? `${c.searched} products searched by name · ${c.yes} photos added · ${c.open} to check` : "Loading…"}>Product photos</Title>
      <p className="text-[14px] text-mist">
        Found by name in Open Food Facts when brand, name and size agree. Is it the same product? Only a photo you mark right shows in the app.
      </p>
      {error && <Card className="mt-3 bg-coral-soft text-coral">{error}</Card>}

      {data && data.open.length === 0 && (
        <Card className="mt-3 text-mist">Nothing to check right now. New suggestions come every few minutes while the search runs.</Card>
      )}

      {data?.open.map((s) => (
        <Card key={s.productId} className="mt-3">
          <div className="flex gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- preview from Open Food Facts while reviewing */}
            <img src={s.imageUrl} alt={s.offName} loading="lazy" className="h-24 w-24 shrink-0 rounded-xl bg-sea object-contain" />
            <div className="min-w-0">
              <p className="font-semibold">{s.name}</p>
              <p className="text-[13.5px] text-mist">
                {s.vendor}
                {s.pack ? ` · ${s.pack}` : ""}
              </p>
              <p className="mt-1.5 text-[13.5px]">
                Photo of: {[s.offBrand.split(",")[0], s.offName, s.offQuantity].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={busy === s.productId} onClick={() => answer(s, false)}>
              Wrong
            </Button>
            <Button disabled={busy === s.productId} onClick={() => answer(s, true)}>
              Right photo
            </Button>
          </div>
        </Card>
      ))}

      {data && data.open.length > 0 && data.counts.open > data.open.length && (
        <Button variant="ghost" className="mt-4" onClick={load}>
          Show the next ones
        </Button>
      )}
      <p className="mt-6 text-[12.5px] text-mist">Photos: Open Food Facts contributors, CC BY-SA.</p>
    </Screen>
  );
}
