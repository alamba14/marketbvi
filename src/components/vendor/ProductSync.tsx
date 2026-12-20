"use client";
// Keep a vendor's products in sync with their own system, every morning (founder 20/12).
// Founder 20/12: it must feel effortless. Not connected: one address, one button. Connected: one status line, and a
// card only when something needs the vendor (a price that moved a lot, products gone from their system).
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Card, cx } from "@/components/ui";
import { formatTimestamp } from "@/domain/dates";
import { usd } from "@/domain/money";
import type { PlanSummary } from "@/domain/vendorSheet";
import type { SyncState } from "@/server/productSync";
import { PlanPreview } from "./PlanPreview";

type Kind = "shopify" | "sheet";
type Checked = PlanSummary & { source: { kind: Kind; url: string } };

async function call(body: object) {
  const res = await fetch("/api/vendor/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const out = await res
    .json()
    .catch(() => ({
      error: `The server didn't answer properly (${res.status}). Try again in a minute.`,
    }));
  if (!res.ok)
    throw new Error(out.error ?? "Couldn't reach it. Try again in a minute.");
  return out;
}

const NAME: Record<Kind, string> = {
  shopify: "Shopify",
  sheet: "your spreadsheet",
};

export function ProductSync({
  vendorId,
  kind: fixed,
  onChanged,
}: {
  vendorId: string;
  kind?: Kind;
  onChanged: () => void;
}) {
  const [sync, setSync] = useState<SyncState | null | undefined>(undefined);
  const [kind, setKind] = useState<Kind>(fixed ?? "shopify");
  const [address, setAddress] = useState("");
  const [checked, setChecked] = useState<Checked | null>(null);
  const [removeMissing, setRemoveMissing] = useState(false);
  // Founder 20/12: a shop's prices can be its walk-in prices. The vendor confirms they're what restaurants pay.
  const [tradePrices, setTradePrices] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(
      `/api/vendor/sync?vendorId=${encodeURIComponent(vendorId)}`,
    );
    const body = await res.json().catch(() => ({}));
    setSync(res.ok ? body.sync : null);
  }, [vendorId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(
    label: string,
    body: object,
    after?: (r: Record<string, unknown>) => void,
  ) {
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

  if (sync === undefined) return <Card className="h-[76px] animate-pulse" />;

  // ── Connected: one line, and a card only when something needs them ──
  if (sync?.enabled) {
    const held = sync.held;
    const prices = held?.change ?? [];
    const gone = held?.missing ?? [];
    const failed = sync.lastStatus === "error";
    return (
      <Card>
        <div className="flex items-center gap-3">
          <span
            className={cx(
              "grid size-10 shrink-0 place-items-center rounded-full",
              failed ? "bg-coral-soft text-coral" : "bg-sea text-palm",
            )}
          >
            <Icon name={failed ? "alert" : "check"} size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Connected to {NAME[sync.kind]}</p>
            <p
              className={cx(
                "text-[13.5px]",
                failed ? "text-coral" : "text-mist",
              )}
            >
              {failed
                ? "Couldn't update this morning"
                : sync.lastRunAt
                  ? `Updated ${formatTimestamp(sync.lastRunAt).replace(/ (am|pm)$/, "\u00a0$1")}`
                  : "Updates every morning"}
            </p>
          </div>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => run("now", { action: "syncNow" }, () => onChanged())}
            className="min-h-11 shrink-0 px-1 font-semibold text-palm disabled:opacity-40"
          >
            {busy === "now" ? "Updating…" : "Update"}
          </button>
        </div>
        {failed && sync.lastMessage && (
          <p className="mt-2 text-[14px] text-coral">{sync.lastMessage}</p>
        )}

        {(prices.length > 0 || gone.length > 0) && (
          <div className="mt-3 rounded-2xl bg-mango-soft p-3.5">
            <p className="font-semibold">
              {prices.length
                ? `${prices.length} price${prices.length === 1 ? "" : "s"} to check`
                : `${gone.length} product${gone.length === 1 ? "" : "s"} no longer in ${NAME[sync.kind]}`}
            </p>
            {prices.length > 0 && (
              <ul className="mt-1.5 space-y-1.5 text-[14.5px]">
                {prices.slice(0, 5).map((c) => (
                  <li
                    key={c.id}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <span className="min-w-0 truncate">{c.after.name}</span>
                    <span className="shrink-0 tabular">
                      <span className="text-mist line-through">
                        {usd(c.before.price)}
                      </span>{" "}
                      <b>{usd(c.after.price)}</b>
                    </span>
                  </li>
                ))}
                {prices.length > 5 && (
                  <li className="text-mist">and {prices.length - 5} more</li>
                )}
              </ul>
            )}
            {prices.length > 0 && gone.length > 0 && (
              <label className="mt-2 flex min-h-11 items-center gap-3 text-[14.5px]">
                <input
                  type="checkbox"
                  checked={removeMissing}
                  onChange={(e) => setRemoveMissing(e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-[var(--color-palm)]"
                />
                Also remove {gone.length} product{gone.length === 1 ? "" : "s"}{" "}
                no longer in {NAME[sync.kind]}
              </label>
            )}
            {!prices.length && (
              <p className="mt-1 text-[14px] text-mist">
                {gone
                  .slice(0, 4)
                  .map((m) => m.name)
                  .join(", ")}
                {gone.length > 4 ? " …" : ""}
              </p>
            )}
            <Button
              full
              size="sm"
              className="mt-3"
              disabled={!!busy}
              onClick={() =>
                run(
                  "apply",
                  {
                    action: "applyHeld",
                    removeMissing: prices.length ? removeMissing : true,
                  },
                  () => {
                    setNote(
                      prices.length
                        ? "Done. Kitchens see the new prices."
                        : "Removed.",
                    );
                    onChanged();
                  },
                )
              }
            >
              {busy === "apply"
                ? "Saving…"
                : prices.length
                  ? `Use the new price${prices.length === 1 ? "" : "s"}`
                  : "Remove them"}
            </Button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => run("dismiss", { action: "dismissHeld" })}
              className="mt-1 min-h-11 w-full text-[14.5px] font-semibold text-palm"
            >
              {prices.length ? "Keep my current prices" : "Keep them"}
            </button>
          </div>
        )}

        {note && (
          <p className="mt-2 text-[14.5px] font-semibold text-palm">{note}</p>
        )}
        {error && (
          <p className="mt-2 text-[14.5px] font-semibold text-coral">{error}</p>
        )}
        <details className="mt-1 text-[13.5px] text-mist">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1">
            How it works <span>⌄</span>
          </summary>
          <p>
            Every morning we read{" "}
            {sync.kind === "shopify" ? sync.url : "your spreadsheet"}. New
            products, stock and small price changes update by themselves. Prices
            that move more than 20% wait for you here.
          </p>
          {sync.lastStatus === "ok" && sync.lastMessage && (
            <p className="mt-1">{sync.lastMessage}.</p>
          )}
          <button
            type="button"
            disabled={!!busy}
            onClick={() => run("off", { action: "disconnect" })}
            className="min-h-11 font-semibold text-coral"
          >
            Disconnect
          </button>
        </details>
      </Card>
    );
  }

  // ── Not connected: one address, one button ──
  const addressLabel =
    kind === "shopify" ? "Your shop's web address" : "Link to your price list";
  return (
    <Card>
      {!fixed && (
        <>
          <p className="font-display text-[19px] font-bold">
            Update prices automatically
          </p>
          <p className="mt-0.5 text-[14.5px] text-mist">
            Connect {kind === "shopify" ? "your Shopify" : "a spreadsheet"} and
            your prices and stock update here every morning.
          </p>
        </>
      )}

      {!checked ? (
        <>
          {!fixed && (
            <div
              className="mt-3 inline-flex rounded-xl bg-sea p-1"
              role="radiogroup"
              aria-label="Where your prices are kept"
            >
              {(["shopify", "sheet"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => {
                    setKind(k);
                    setError(null);
                  }}
                  className={cx(
                    "min-h-10 rounded-lg px-4 text-[14.5px] font-semibold transition",
                    kind === k ? "bg-white text-ink shadow-sm" : "text-mist",
                  )}
                >
                  {k === "shopify" ? "Shopify" : "Spreadsheet"}
                </button>
              ))}
            </div>
          )}
          <label
            className={cx(
              "block text-[13.5px] font-semibold text-mist",
              fixed ? "" : "mt-3",
            )}
          >
            {addressLabel}
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              inputMode="url"
              autoComplete="off"
              className="mt-1 h-12 w-full rounded-xl bg-sea px-3 text-[16px] font-normal text-ink outline-none focus:ring-2 focus:ring-palm"
              placeholder={
                kind === "shopify"
                  ? "yourshop.myshopify.com"
                  : "Google Sheets or file link"
              }
            />
          </label>
          <p className="mt-1.5 text-[13px] text-mist">
            {kind === "shopify"
              ? "Find it in Shopify: Settings → Domains."
              : "Share it as “Anyone with the link can view”."}
          </p>
          {error && (
            <p className="mt-2 text-[14.5px] font-semibold text-coral">
              {error}
            </p>
          )}
          <Button
            full
            className="mt-3"
            disabled={!address.trim() || !!busy}
            onClick={() =>
              run("check", { action: "check", kind, address }, (r) => {
                setChecked(r as unknown as Checked);
                setRemoveMissing(false);
                setTradePrices(false);
              })
            }
          >
            {busy === "check" ? "Reading your products…" : "Connect"}
          </Button>
        </>
      ) : (
        <>
          <PlanPreview
            preview={checked}
            removeMissing={removeMissing}
            onRemoveMissing={setRemoveMissing}
            source="shop"
          />
          <label className="mt-3 flex min-h-11 items-center gap-3 rounded-2xl bg-sea px-3.5 py-2.5 text-[14.5px] font-semibold">
            <input
              type="checkbox"
              checked={tradePrices}
              onChange={(e) => setTradePrices(e.target.checked)}
              className="h-5 w-5 shrink-0 accent-[var(--color-palm)]"
            />
            These are the prices I charge restaurants
          </label>
          {error && (
            <p className="mt-2 text-[14.5px] font-semibold text-coral">
              {error}
            </p>
          )}
          <Button
            full
            className="mt-3"
            disabled={!!busy || !tradePrices}
            onClick={() =>
              run(
                "connect",
                {
                  action: "connect",
                  kind,
                  address,
                  removeMissing,
                  tradePrices,
                },
                (r) => {
                  setChecked(null);
                  setNote(`Connected. ${r.added} added, ${r.changed} updated.`);
                  onChanged();
                },
              )
            }
          >
            {busy === "connect"
              ? "Saving…"
              : `Connect and update ${checked.add + checked.change} products`}
          </Button>
          <button
            type="button"
            onClick={() => setChecked(null)}
            className="mt-1 min-h-11 w-full text-[14.5px] font-semibold text-palm"
          >
            Back
          </button>
        </>
      )}
      {note && (
        <p className="mt-2 text-[14.5px] font-semibold text-palm">{note}</p>
      )}
    </Card>
  );
}
