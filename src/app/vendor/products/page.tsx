"use client";
// Vendors keep their own products (founder, 8/12). One product: tap it → stock, price, pack, remove.
// Many: download the list, change it in Excel or Numbers, upload → see what changes → confirm.
// Packing staff change stock only. Kitchens see every change straight away.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ProductIcon } from "@/components/ProductIcon";
import { Icon } from "@/components/Icon";
import { Button, Card, Pill, Screen, SectionLabel, Title, cx } from "@/components/ui";
import { categoryLabel } from "@/components/labels";
import { parseCsvTable } from "@/domain/catalogImport";
import { usd } from "@/domain/money";
import { uploadCsv } from "@/domain/vendorSheet";
import { looksLikeXlsx, readXlsx } from "@/lib/xlsx";
import type { Category, Product } from "@/domain/types";
import { dataSource } from "@/lib/supabase";
import { useSession } from "@/state/stores";

const STOCK: { v: Product["availability"]; label: string }[] = [
  { v: "in", label: "In stock" },
  { v: "low", label: "Running low" },
  { v: "out", label: "Out" },
];
const CATS = Object.keys(categoryLabel) as Category[];
const PAGE = 40;

interface SheetPreview {
  add: number; change: number; unchanged: number; missing: number; bigRises: number; problemCount: number;
  addSample: string[]; missingSample: string[]; otherSample: string[]; otherCount: number;
  priceSample: { name: string; before: number; after: number; bigRise: boolean }[];
  problems: { row: number; text: string }[];
  shopify?: boolean; notActive?: number;
}

async function call(body: object) {
  const res = await fetch("/api/vendor/products", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({ error: `The server didn't answer properly (${res.status}). Try again in a minute.` }));
  if (!res.ok) throw new Error(out.error ?? "Couldn't save. Try again in a minute.");
  return out;
}

const input = "h-12 w-full rounded-xl bg-sea px-3 text-[16px] outline-none focus:ring-2 focus:ring-palm";

export default function VendorProducts() {
  const vendorId = useSession((s) => s.session?.vendorId) ?? "";
  const [products, setProducts] = useState<Product[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "low" | "out">("all");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/vendor/products?vendorId=${encodeURIComponent(vendorId)}`);
      const body = await res.json().catch(() => ({ error: `The server didn't answer properly (${res.status}).` }));
      if (!res.ok) return setError(body.error ?? "Couldn't load your products.");
      setProducts(body.products);
      setCanEdit(!!body.canEdit);
    } catch {
      setError("No connection to the server. Check the signal and try again.");
    }
  }, [vendorId]);
  useEffect(() => {
    if (dataSource === "supabase" && vendorId) void load();
  }, [load, vendorId]);

  async function save(body: object, done: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await call({ vendorId, ...body });
      setNote(r.bigRises ? `${done} The price went up more than 20%, so the MarketBVI order desk will double-check it.` : done);
      await load();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const visible = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (products ?? []).filter((p) => (filter === "all" || p.availability === filter) && (!t || `${p.name} ${p.pack} ${p.sku}`.toLowerCase().includes(t)));
  }, [products, q, filter]);
  const counts = { low: products?.filter((p) => p.availability === "low").length ?? 0, out: products?.filter((p) => p.availability === "out").length ?? 0 };

  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>Products</Title>
        <Card className="text-mist">On the live app, vendors keep their own products here: stock, prices, new products, or a whole price list at once.</Card>
      </Screen>
    );

  return (
    <Screen>
      <Title sub={products ? `${products.length} products. Kitchens see every change straight away.` : "Loading…"}>Products</Title>
      {error && <Card className="mb-3 bg-coral-soft text-coral">{error}</Card>}
      {note && (
        <Card className="mb-3 flex items-start justify-between gap-3 bg-sea">
          <span>{note}</span>
          <button onClick={() => setNote(null)} aria-label="Close" className="-m-2 grid h-11 w-11 shrink-0 place-items-center text-mist">
            <Icon name="x" size={18} />
          </button>
        </Card>
      )}

      <label className="flex items-center gap-2.5 rounded-2xl bg-white px-3.5 text-mist">
        <Icon name="search" size={20} />
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setShown(PAGE); }}
          placeholder="Find a product or code"
          aria-label="Find a product"
          className="h-[50px] flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-mist"
        />
      </label>
      <div className="mt-3 flex gap-2">
        {([["all", "All"], ["low", `Running low (${counts.low})`], ["out", `Out (${counts.out})`]] as const).map(([k, label]) => (
          <button key={k} onClick={() => { setFilter(k); setShown(PAGE); }} className={cx("min-h-11 rounded-full px-3.5 text-[14.5px] font-medium", filter === k ? "bg-ink text-white" : "bg-white")}>
            {label}
          </button>
        ))}
      </div>

      <ul className="mt-2">
        {visible.slice(0, shown).map((p) => (
          <li key={p.id} className="border-b border-line">
            <button onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id} className="flex w-full items-center gap-3 py-3 text-left">
              <ProductIcon category={p.category} name={p.name} size={40} product={p} />
              <span className="min-w-0 flex-1">
                <span className="block leading-snug font-semibold">{p.name}</span>
                <span className="block text-[13.5px] text-mist">{p.pack} · code {p.sku}</span>
              </span>
              <span className="text-right">
                <span className="block font-semibold tabular">{usd(p.price)}</span>
                {p.availability !== "in" && <Pill tone={p.availability === "out" ? "coral" : "mango"}>{p.availability === "out" ? "Out" : "Low"}</Pill>}
              </span>
            </button>
            {open === p.id && <Editor p={p} canEdit={canEdit} busy={busy} onSave={(fields, done) => save({ action: "change", id: p.id, fields }, done)} onRemove={() => save({ action: "remove", id: p.id }, `${p.name} removed. Kitchens no longer see it.`).then((ok) => ok && setOpen(null))} />}
          </li>
        ))}
      </ul>
      {visible.length > shown && (
        <button onClick={() => setShown(shown + PAGE * 3)} className="mt-2 min-h-11 w-full rounded-2xl bg-white text-[15px] font-semibold text-palm">
          Show more ({visible.length - shown} left)
        </button>
      )}
      {products && visible.length === 0 && <p className="py-6 text-mist">Nothing matches. Try another word or the code.</p>}

      {canEdit && (
        <>
          <SectionLabel>Add a product</SectionLabel>
          {adding ? (
            <AddForm busy={busy} onCancel={() => setAdding(false)} onAdd={(fields) => save({ action: "add", fields }, `${fields.name} added. Kitchens can order it now.`).then((ok) => ok && setAdding(false))} />
          ) : (
            <Button variant="secondary" full onClick={() => setAdding(true)}>
              <Icon name="plus" size={18} /> Add a product
            </Button>
          )}
          <SectionLabel>Many changes at once</SectionLabel>
          <Sheet vendorId={vendorId} onDone={async (msg) => { setNote(msg); await load(); }} />
        </>
      )}
    </Screen>
  );
}

function Editor({ p, canEdit, busy, onSave, onRemove }: { p: Product; canEdit: boolean; busy: boolean; onSave: (f: Partial<Product>, done: string) => void; onRemove: () => void }) {
  const [price, setPrice] = useState(p.price.toFixed(2));
  const [pack, setPack] = useState(p.pack);
  const [name, setName] = useState(p.name);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const dirty = Number(price) !== p.price || pack.trim() !== p.pack || name.trim() !== p.name;
  return (
    <div className="mb-3 rounded-2xl bg-white p-3">
      <p className="mb-1.5 text-[13.5px] font-semibold text-mist">Stock</p>
      <div className="grid grid-cols-3 gap-1.5">
        {STOCK.map((s) => (
          <button
            key={s.v}
            disabled={busy}
            onClick={() => s.v !== p.availability && onSave({ availability: s.v }, `${p.name}: ${s.label.toLowerCase()}.`)}
            className={cx("min-h-11 rounded-xl text-[14.5px] font-semibold", p.availability === s.v ? (s.v === "in" ? "bg-palm text-white" : s.v === "low" ? "bg-mango text-ink" : "bg-coral text-white") : "bg-sea text-ink")}
          >
            {s.label}
          </button>
        ))}
      </div>
      {canEdit && (
        <>
          <div className="mt-3 grid grid-cols-[1fr_8rem] gap-2">
            <label className="text-[13.5px] font-semibold text-mist">
              Pack
              <input value={pack} onChange={(e) => setPack(e.target.value)} className={cx(input, "mt-1 font-normal text-ink")} />
            </label>
            <label className="text-[13.5px] font-semibold text-mist">
              Price per {p.unit}
              <input value={price} inputMode="decimal" onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} className={cx(input, "mt-1 font-normal text-ink tabular")} />
            </label>
          </div>
          <label className="mt-2 block text-[13.5px] font-semibold text-mist">
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} className={cx(input, "mt-1 font-normal text-ink")} />
          </label>
          <div className="mt-3 flex items-center justify-between gap-2">
            {confirmRemove ? (
              <span className="flex items-center gap-2 text-[14px]">
                Remove it?
                <Button size="sm" variant="secondary" disabled={busy} onClick={onRemove}>Yes, remove</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>No</Button>
              </span>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(true)}>Remove</Button>
            )}
            {!confirmRemove && (
              <Button size="sm" disabled={!dirty || busy || !(Number(price) > 0)} onClick={() => onSave({ price: Number(price), pack: pack.trim(), name: name.trim() }, `${name.trim()} saved.`)}>
                Save
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function AddForm({ busy, onAdd, onCancel }: { busy: boolean; onAdd: (f: Partial<Product> & { name: string }) => void; onCancel: () => void }) {
  const [f, setF] = useState({ name: "", pack: "", unit: "case", price: "", category: "dry" as Category });
  const ok = f.name.trim() && Number(f.price) > 0 && f.unit.trim();
  return (
    <Card>
      <label className="block text-[13.5px] font-semibold text-mist">
        Name
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Limes" className={cx(input, "mt-1 font-normal text-ink")} />
      </label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-[13.5px] font-semibold text-mist">
          Pack
          <input value={f.pack} onChange={(e) => setF({ ...f, pack: e.target.value })} placeholder="Case 40 lb" className={cx(input, "mt-1 font-normal text-ink")} />
        </label>
        <label className="text-[13.5px] font-semibold text-mist">
          Sold by
          <input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="case, bottle, lb" className={cx(input, "mt-1 font-normal text-ink")} />
        </label>
        <label className="text-[13.5px] font-semibold text-mist">
          Price
          <input value={f.price} inputMode="decimal" onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d.]/g, "") })} placeholder="0.00" className={cx(input, "mt-1 font-normal text-ink tabular")} />
        </label>
        <label className="text-[13.5px] font-semibold text-mist">
          Type
          <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as Category })} className={cx(input, "mt-1 font-normal text-ink")}>
            {CATS.map((c) => <option key={c} value={c}>{categoryLabel[c]}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button size="sm" disabled={!ok || busy} onClick={() => onAdd({ name: f.name.trim(), pack: f.pack.trim(), unit: f.unit.trim(), price: Number(f.price), category: f.category })}>Add product</Button>
      </div>
    </Card>
  );
}

/** The uploaded file (Excel or CSV, ours or Shopify's) → the CSV the server reads. */
async function sheetText(f: File): Promise<string> {
  const buf = await f.arrayBuffer();
  if (looksLikeXlsx(buf)) return uploadCsv(await readXlsx(buf));
  const text = new TextDecoder().decode(buf);
  return uploadCsv(parseCsvTable(text));
}

function Sheet({ vendorId, onDone }: { vendorId: string; onDone: (msg: string) => void }) {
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
  return (
    <Card>
      <ol className="list-decimal space-y-1 pl-5 text-[14.5px]">
        <li>
          <a href={`/api/vendor/products?vendorId=${encodeURIComponent(vendorId)}&format=csv`} className="font-semibold text-palm underline underline-offset-[3px]">
            Download your list
          </a>{" "}
          and open it in Excel or Numbers.
        </li>
        <li>Change prices and stock, add rows (leave the code empty), delete rows you no longer sell. Save it (Excel or CSV).</li>
        <li>Upload it. You&rsquo;ll see every change before anything is saved.</li>
      </ol>
      <p className="mt-2 text-[14px] text-mist">
        On Shopify? Upload Shopify&rsquo;s product export as it is (Products → Export, CSV or Excel). Draft and archived products are left out.
      </p>
      <label className="mt-3 flex min-h-12 cursor-pointer items-center justify-center rounded-2xl bg-sea px-4 font-semibold text-palm">
        {busy && !preview ? "Reading the sheet…" : file || "Upload your sheet"}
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
        <div className="mt-3 space-y-2 text-[14.5px]">
          {preview.shopify && (
            <p className="text-mist">
              Read as your Shopify export{preview.notActive ? ` (${preview.notActive} draft or archived product${preview.notActive === 1 ? "" : "s"} left out)` : ""}.
            </p>
          )}
          <p className="font-semibold">
            {preview.add} new · {preview.change} changed · {preview.unchanged} the same
          </p>
          {preview.addSample.length > 0 && <p className="text-mist">New: {preview.addSample.join("; ")}{preview.add > preview.addSample.length ? " …" : ""}</p>}
          {preview.priceSample.length > 0 && (
            <ul className="text-mist">
              {preview.priceSample.map((x) => (
                <li key={x.name} className={cx(x.bigRise && "font-semibold text-coral")}>
                  {x.name}: {usd(x.before)} → {usd(x.after)}{x.bigRise ? " (up more than 20%, please check)" : ""}
                </li>
              ))}
            </ul>
          )}
          {preview.otherSample.length > 0 && (
            <div className="text-mist">
              <p className="font-semibold text-ink">Other changes ({preview.otherCount}):</p>
              <ul>
                {preview.otherSample.map((t) => (
                  <li key={t}>{t}</li>
                ))}
                {preview.otherCount > preview.otherSample.length && <li>…</li>}
              </ul>
            </div>
          )}
          {preview.problemCount > 0 && (
            <div className="rounded-xl bg-sand p-2.5">
              <p className="font-semibold">{preview.problemCount} row{preview.problemCount === 1 ? "" : "s"} left as they were:</p>
              <ul>{preview.problems.map((p) => <li key={p.row}>Row {p.row}: {p.text}</li>)}</ul>
            </div>
          )}
          {preview.missing > 0 && (
            <label className="flex min-h-11 items-start gap-2.5 rounded-xl bg-sea p-2.5">
              <input type="checkbox" checked={removeMissing} onChange={(e) => setRemoveMissing(e.target.checked)} className="mt-1 h-5 w-5 accent-[var(--color-palm)]" />
              <span>
                Also remove the <b>{preview.missing}</b> product{preview.missing === 1 ? "" : "s"} not on your sheet ({preview.missingSample.join(", ")}{preview.missing > preview.missingSample.length ? " …" : ""}).
                <span className="block text-[13px] text-mist">Leave this off if your sheet is only part of your list.</span>
              </span>
            </label>
          )}
          <Button full disabled={busy || !!nothing} onClick={apply}>
            {busy ? "Saving…" : nothing ? "Nothing to change" : "Save these changes"}
          </Button>
        </div>
      )}
    </Card>
  );
}
