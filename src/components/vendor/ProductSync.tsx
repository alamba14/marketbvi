"use client";
// Keep a vendor's products in sync with their own system, every morning (founder 20/12).
// Connect: pick Shopify or a spreadsheet link → check what would change → save, and from tomorrow it runs by itself.
// Connected: when it last ran, "Sync now", and the changes waiting for the vendor's OK (big price moves, products
// no longer in their system).
import { useCallback, useEffect, useState } from "react";
import { Button, Card, cx } from "@/components/ui";
import { formatTimestamp, friendlyTime } from "@/domain/dates";
import { usd } from "@/domain/money";
import { syncSettings } from "@/domain/settings";
import type { PlanSummary } from "@/domain/vendorSheet";
import type { SyncState } from "@/server/productSync";
import { PlanPreview } from "./PlanPreview";

type Kind = "shopify" | "sheet";
type Checked = PlanSummary & { source: { kind: Kind; url: string } };

async function call(body: object) {
  const res = await fetch("/api/vendor/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({ error: `The server didn't answer properly (${res.status}). Try again in a minute.` }));
  if (!res.ok) throw new Error(out.error ?? "Couldn't reach it. Try again in a minute.");
  return out;
}

const input = "mt-1 h-12 w-full rounded-xl bg-sea px-3 text-[16px] outline-none focus:ring-2 focus:ring-palm";
const pct = Math.round(syncSettings.holdPriceChangeOver * 100);

export function ProductSync({ vendorId, onChanged }: { vendorId: string; onChanged: () => void }) {
  const [sync, setSync] = useState<SyncState | null | undefined>(undefined);
  const [kind, setKind] = useState<Kind>("shopify");
  const [address, setAddress] = useState("");
  const [checked, setChecked] = useState<Checked | null>(null);
  const [removeMissing, setRemoveMissing] = useState(false);
  // Founder 20/12: a shop's prices can be its walk-in prices. The vendor confirms they're what restaurants pay.
  const [tradePrices, setTradePrices] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/vendor/sync?vendorId=${encodeURIComponent(vendorId)}`);
    const body = await res.json().catch(() => ({}));
    setSync(res.ok ? body.sync : null);
  }, [vendorId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(label: string, body: object, after?: (r: Record<string, unknown>) => void) {
    setBusy(label);
    setError(null);
    setNote(null);
    try {
      const r = await call({ vendorId, ...body });
      if (r.sync !== undefined) setSync(r.sync);
      after?.(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  if (sync === undefined) return <Card className="text-mist">Loading…</Card>;

  // ── Connected ──
  if (sync?.enabled) {
    const where = sync.kind === "shopify" ? `your Shopify shop (${sync.url})` : "your spreadsheet link";
    const held = sync.held;
    return (
      <Card>
        <p className="font-semibold">In sync with {where}</p>
        <p className="text-[14px] text-mist">Every morning from {friendlyTime(syncSettings.runFrom)}: new products, stock and price changes under {pct}% go live by themselves.</p>
        {sync.lastRunAt && (
          <p className={cx("mt-2 text-[14.5px]", sync.lastStatus === "error" && "font-semibold text-coral")}>
            Last sync {formatTimestamp(sync.lastRunAt)}:{" "}
            {sync.lastStatus === "error"
              ? sync.lastMessage
              : sync.lastCounts
                ? `${sync.lastCounts.added} added, ${sync.lastCounts.changed} updated${sync.lastCounts.held ? `, ${sync.lastCounts.held} waiting for you` : ""}.`
                : "done."}
          </p>
        )}
        {sync.lastStatus === "ok" && sync.lastMessage && <p className="text-[13.5px] text-mist">{sync.lastMessage}</p>}

        {held && (held.change.length > 0 || held.missing.length > 0) && (
          <div className="mt-3 rounded-xl bg-mango-soft p-3 text-[14.5px]">
            <p className="font-semibold">Waiting for your OK</p>
            {held.change.length > 0 && (
              <>
                <p className="text-[13.5px] text-mist">These prices moved more than {pct}% in your system. Kitchens still see the old price.</p>
                <ul className="mt-1">
                  {held.change.slice(0, 12).map((c) => (
                    <li key={c.id}>
                      {c.after.name}: {usd(c.before.price)} → <b>{usd(c.after.price)}</b>
                    </li>
                  ))}
                  {held.change.length > 12 && <li>and {held.change.length - 12} more</li>}
                </ul>
              </>
            )}
            {held.missing.length > 0 && (
              <label className="mt-2 flex min-h-11 items-start gap-2.5">
                <input type="checkbox" checked={removeMissing} onChange={(e) => setRemoveMissing(e.target.checked)} className="mt-1 h-5 w-5 accent-[var(--color-palm)]" />
                <span>
                  Also remove the <b>{held.missing.length}</b> product{held.missing.length === 1 ? "" : "s"} no longer in your system ({held.missing.slice(0, 6).map((m) => m.name).join(", ")}
                  {held.missing.length > 6 ? " …" : ""}).
                </span>
              </label>
            )}
            <Button full className="mt-2" disabled={!!busy || (!held.change.length && !removeMissing)} onClick={() => run("apply", { action: "applyHeld", removeMissing }, () => { setNote("Done. Kitchens see the new prices now."); onChanged(); })}>
              {busy === "apply" ? "Saving…" : held.change.length ? `Use the new price${held.change.length === 1 ? "" : "s"}` : "Remove them"}
            </Button>
            <button type="button" disabled={!!busy} onClick={() => run("dismiss", { action: "dismissHeld" })} className="mt-1 min-h-11 w-full text-[14.5px] font-semibold text-palm">
              Keep my current prices here
            </button>
          </div>
        )}

        {note && <p className="mt-2 text-[14.5px] font-semibold text-palm">{note}</p>}
        {error && <p className="mt-2 text-[14.5px] font-semibold text-coral">{error}</p>}
        <div className="mt-3 flex gap-2">
          <Button variant="secondary" className="flex-1" disabled={!!busy} onClick={() => run("now", { action: "syncNow" }, () => onChanged())}>
            {busy === "now" ? "Syncing…" : "Sync now"}
          </Button>
          <Button variant="ghost" disabled={!!busy} onClick={() => run("off", { action: "disconnect" })}>
            Stop syncing
          </Button>
        </div>
      </Card>
    );
  }

  // ── Not connected: connect ──
  return (
    <Card>
      <p className="text-[15px]">Your prices and stock follow your own system every morning, so you don&rsquo;t have to update them twice.</p>
      <div className="mt-3 flex gap-2" role="radiogroup" aria-label="Where your products are kept">
        {(
          [
            ["shopify", "My Shopify shop"],
            ["sheet", "A spreadsheet link"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => {
              setKind(k);
              setChecked(null);
              setTradePrices(false);
              setError(null);
            }}
            className={cx("min-h-11 flex-1 rounded-xl px-3 text-[14.5px] font-semibold", kind === k ? "bg-palm text-white" : "bg-sea text-palm")}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="mt-3 block text-[14px] font-semibold">
        {kind === "shopify" ? "Your shop's web address (the one customers use)" : "The link to your price list (Google Sheets, Excel or CSV)"}
        <input
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            setChecked(null);
          }}
          inputMode="url"
          autoComplete="off"
          className={input}
          placeholder={kind === "shopify" ? "yourshop.com" : "https://docs.google.com/spreadsheets/…"}
        />
      </label>
      <p className="mt-1 text-[13px] text-mist">
        {kind === "shopify"
          ? "We read the products shown on your online shop: names, prices and whether they're in stock. Nothing changes in Shopify."
          : "In Google Sheets: Share → General access → Anyone with the link (Viewer), then copy the link. Same columns as your downloaded list, or a Shopify export."}
      </p>
      {error && <p className="mt-2 text-[14.5px] font-semibold text-coral">{error}</p>}
      {!checked ? (
        <Button full variant="secondary" className="mt-3" disabled={!address.trim() || !!busy} onClick={() => run("check", { action: "check", kind, address }, (r) => { setChecked(r as unknown as Checked); setRemoveMissing(false); })}>
          {busy === "check" ? "Reading your products…" : "Check what would change"}
        </Button>
      ) : (
        <>
          <PlanPreview preview={checked} removeMissing={removeMissing} onRemoveMissing={setRemoveMissing} source="shop" />
          <label className="mt-3 flex min-h-11 items-start gap-2.5 rounded-xl bg-sea p-2.5 text-[14.5px]">
            <input type="checkbox" checked={tradePrices} onChange={(e) => setTradePrices(e.target.checked)} className="mt-1 h-5 w-5 accent-[var(--color-palm)]" />
            <span>
              <b>The prices in {kind === "shopify" ? "my Shopify" : "this list"} are the prices I charge hotels and restaurants.</b>
              <span className="block text-[13px] text-mist">If your {kind === "shopify" ? "shop shows" : "list has"} walk-in prices, don&rsquo;t connect: upload your trade price list instead.</span>
            </span>
          </label>
          <p className="mt-2 text-[13.5px] text-mist">
            After this, every morning from {friendlyTime(syncSettings.runFrom)}: new products, stock and price changes under {pct}% go live by themselves. Bigger price changes, and products no longer in your system, wait for your OK here.
          </p>
          <Button full className="mt-3" disabled={!!busy || !tradePrices} onClick={() => run("connect", { action: "connect", kind, address, removeMissing, tradePrices }, (r) => { setChecked(null); setNote(`Connected. ${r.added} added, ${r.changed} updated.`); onChanged(); })}>
            {busy === "connect" ? "Saving…" : "Save and keep in sync"}
          </Button>
        </>
      )}
      {note && <p className="mt-2 text-[14.5px] font-semibold text-palm">{note}</p>}
    </Card>
  );
}
