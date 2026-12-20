"use client";
// Upload a whole price list (the vendor's own list from here, or Shopify's export as it is). Excel or CSV.
// Shown on Products → Keep prices up to date. Nothing is saved until the vendor taps Save.
import { useState } from "react";
import { Button, Card } from "@/components/ui";
import { parseCsvTable } from "@/domain/catalogImport";
import { uploadCsv, type PlanSummary } from "@/domain/vendorSheet";
import { looksLikeXlsx, readXlsx } from "@/lib/xlsx";
import { PlanPreview } from "./PlanPreview";

type SheetPreview = PlanSummary;

async function call(body: object) {
  const res = await fetch("/api/vendor/products", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({ error: `The server didn't answer properly (${res.status}). Try again in a minute.` }));
  if (!res.ok) throw new Error(out.error ?? "Couldn't save. Try again in a minute.");
  return out;
}

/** The uploaded file (Excel or CSV, ours or Shopify's) → the CSV the server reads. */
async function sheetText(f: File): Promise<string> {
  const buf = await f.arrayBuffer();
  if (looksLikeXlsx(buf)) return uploadCsv(await readXlsx(buf));
  const text = new TextDecoder().decode(buf);
  return uploadCsv(parseCsvTable(text));
}

export function UploadList({ vendorId, onDone }: { vendorId: string; onDone: (msg: string) => void }) {
  const [csv, setCsv] = useState<string | null>(null);
  const [file, setFile] = useState("");
  const [preview, setPreview] = useState<SheetPreview | null>(null);
  const [removeMissing, setRemoveMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check(text: string) {
    setBusy(true);
    setError(null);
    try {
      const p: SheetPreview = await call({ vendorId, action: "sheet", csv: text });
      setPreview(p);
      setRemoveMissing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read the sheet.");
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!csv) return;
    setBusy(true);
    setError(null);
    try {
      const r = await call({ vendorId, action: "applySheet", csv, removeMissing });
      onDone(`Done: ${r.added} added, ${r.changed} changed${r.removed ? `, ${r.removed} removed` : ""}.${r.bigRises ? ` ${r.bigRises} price${r.bigRises === 1 ? "" : "s"} went up more than 20%; the order desk will double-check.` : ""}`);
      setPreview(null);
      setCsv(null);
      setFile("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the sheet.");
    } finally {
      setBusy(false);
    }
  }

  const nothing = preview && !preview.add && !preview.change && !(removeMissing && preview.missing);
  const saveCount = preview ? preview.add + preview.change + (removeMissing ? preview.missing : 0) : 0;
  return (
    <Card className="mt-3">
      <p className="font-display text-[19px] font-bold">Upload a price list</p>
      <p className="mt-0.5 text-[14.5px] text-mist">
        Your Shopify export as it is, or{" "}
        <a href={`/api/vendor/products?vendorId=${encodeURIComponent(vendorId)}&format=csv`} className="font-semibold text-palm underline underline-offset-[3px]">
          your list from here
        </a>{" "}
        with your changes. Excel or CSV.
      </p>
      <label className="mt-3 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
        {busy && !preview ? "Reading your list…" : file || "Choose file"}
        <input
          type="file"
          accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setFile(f.name);
            let text: string;
            try {
              text = await sheetText(f);
            } catch {
              setPreview(null);
              setCsv(null);
              return setError("Couldn't open this file. Save it as Excel (.xlsx) or CSV and upload it again.");
            }
            setCsv(text);
            await check(text);
          }}
        />
      </label>
      {error && <p className="mt-2 text-[14px] font-semibold text-coral">{error}</p>}
      {preview && (
        <div>
          <PlanPreview preview={preview} removeMissing={removeMissing} onRemoveMissing={setRemoveMissing} />
          <Button full className="mt-3" disabled={busy || !!nothing} onClick={apply}>
            {busy ? "Saving…" : nothing ? "Nothing to change" : `Save ${saveCount} change${saveCount === 1 ? "" : "s"}`}
          </Button>
        </div>
      )}
    </Card>
  );
}
