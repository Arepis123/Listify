"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { compressReceipt } from "@/lib/image";
import { money, qty as fmtQty, shortDate } from "@/lib/format";
import type { List, ListItem, Receipt, ReceiptLine } from "@/lib/types";

interface Props {
  list: List;
  items: ListItem[];
  initialReceipt: Receipt | null;
  initialLines: ReceiptLine[];
  imageUrl: string | null;
  keepImages: boolean;
}

type Phase = "idle" | "compressing" | "uploading" | "waking" | "reading";
const PHASE_TEXT: Record<Phase, string> = {
  idle: "",
  compressing: "Preparing photo…",
  uploading: "Uploading…",
  waking: "Waking up the receipt reader (can take ~1 min after a quiet day)…",
  reading: "Reading items and prices…",
};

async function wakeOcr(onTick: (s: number) => void): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < 180_000) {
    try {
      const r = await fetch("/api/ocr/wake", { cache: "no-store" });
      if (r.ok && (await r.json()).ready) return true;
    } catch { /* keep trying */ }
    onTick(Math.round((Date.now() - started) / 1000));
    await new Promise((res) => setTimeout(res, 4000));
  }
  return false;
}

export function ReceiptFlow({ list, items, initialReceipt, initialLines, imageUrl, keepImages }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const [receipt, setReceipt] = useState(initialReceipt);
  const [phase, setPhase] = useState<Phase>("idle");
  const [waited, setWaited] = useState(0);
  const [error, setError] = useState<string | null>(initialReceipt?.status === "failed" ? initialReceipt.error : null);
  const [preview, setPreview] = useState<string | null>(null);

  // server data is the source of truth after router.refresh()
  const [prevInitial, setPrevInitial] = useState(initialReceipt);
  if (prevInitial !== initialReceipt) {
    setPrevInitial(initialReceipt);
    setReceipt(initialReceipt);
  }

  // start waking the OCR server as soon as the screen opens
  useEffect(() => {
    if (!initialReceipt || initialReceipt.status !== "confirmed") fetch("/api/ocr/wake").catch(() => {});
  }, [initialReceipt]);

  async function scan(receiptId: string) {
    setPhase("waking");
    setWaited(0);
    if (!(await wakeOcr(setWaited))) {
      setPhase("idle");
      setError("The receipt reader didn't wake up. Check the Hugging Face Space is running, then try again.");
      return;
    }
    setPhase("reading");
    const res = await fetch(`/api/receipts/${receiptId}/scan`, { method: "POST" });
    const body = await res.json().catch(() => ({}));
    setPhase("idle");
    if (!res.ok) {
      setError(body.error ?? "Scan failed");
      setReceipt((r) => (r ? { ...r, status: "failed" } : r));
      return;
    }
    router.refresh();
  }

  async function onFile(file: File) {
    setError(null);
    setPreview(URL.createObjectURL(file));
    try {
      setPhase("compressing");
      const blob = await compressReceipt(file);

      setPhase("uploading");
      let r = receipt;
      if (!r) {
        const { data, error } = await supabase
          .from("receipts")
          .insert({ household_id: list.household_id, list_id: list.id })
          .select("*")
          .single();
        if (error) throw error;
        r = data as Receipt;
      }
      const path = `${list.household_id}/${r.id}.jpg`;
      const { error: upErr } = await supabase.storage
        .from("receipts")
        .upload(path, blob, { contentType: "image/jpeg", upsert: true });
      if (upErr) throw upErr;
      const { data: updated, error: updErr } = await supabase
        .from("receipts")
        .update({ storage_path: path, status: "uploaded", error: null })
        .eq("id", r.id)
        .select("*")
        .single();
      if (updErr) throw updErr;
      setReceipt(updated as Receipt);
      await scan(r.id);
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const busy = phase !== "idle";
  const showReview = !busy && receipt && (receipt.status === "review" || receipt.status === "confirmed") && initialLines.length > 0;

  return (
    <main className="px-4 pt-4">
      <header className="mb-4 flex items-center gap-2">
        <Link href={`/lists/${list.id}`} className="btn btn-ghost btn-circle btn-sm shrink-0" aria-label="Back">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M15 18l-6-6 6-6" /></svg>
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold">Receipt</h1>
          <p className="text-base-content/60 truncate text-sm">{list.title}</p>
        </div>
      </header>

      {busy && (
        <div className="rounded-box border border-base-300 bg-base-100 flex flex-col items-center gap-4 p-8 text-center">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="max-h-48 rounded-lg object-contain opacity-60" />
          )}
          <span className="loading loading-spinner loading-lg text-primary" />
          <p className="text-sm">{PHASE_TEXT[phase]}{phase === "waking" && waited > 0 ? ` ${waited}s` : ""}</p>
        </div>
      )}

      {!busy && error && (
        <div role="alert" className="alert alert-warning alert-soft mb-4 flex-col items-start text-sm">
          <p>{error}</p>
          {receipt?.storage_path && (
            <button className="btn btn-sm mt-3" onClick={() => { setError(null); scan(receipt.id); }}>Try again</button>
          )}
        </div>
      )}

      {!busy && !showReview && (
        <Uploader onFile={onFile} hasImage={Boolean(receipt?.storage_path)} />
      )}

      {showReview && receipt && (
        <ReviewEditor
          key={`${receipt.status}-${initialLines[0]?.id}`}
          receipt={receipt}
          initialLines={initialLines}
          items={items}
          imageUrl={imageUrl}
          keepImages={keepImages}
          onRescan={() => scan(receipt.id)}
          onReplace={onFile}
        />
      )}
    </main>
  );
}

function Uploader({ onFile, hasImage }: { onFile: (f: File) => void; hasImage: boolean }) {
  return (
    <div className="rounded-box border border-base-300 bg-base-100 p-6 text-center">
      <p className="mb-1 font-medium">{hasImage ? "Upload a clearer photo" : "Scan your receipt"}</p>
      <p className="text-base-content/60 mb-5 text-sm">
        Lay it flat in good light and fit the whole receipt in the photo. Items and prices are detected automatically.
      </p>
      <div className="grid gap-2">
        <label className="btn btn-primary btn-lg">
          Take photo
          <input type="file" accept="image/*" capture="environment" className="hidden"
            onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
        <label className="btn btn-lg">
          Choose from gallery
          <input type="file" accept="image/*" className="hidden"
            onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
      </div>
    </div>
  );
}

const NEW_ITEM = "__new__";

function ReviewEditor({ receipt, initialLines, items, imageUrl, keepImages, onRescan, onReplace }: {
  receipt: Receipt; initialLines: ReceiptLine[]; items: ListItem[]; imageUrl: string | null;
  keepImages: boolean; onRescan: () => void; onReplace: (f: File) => void;
}) {
  const supabase = createClient();
  const router = useRouter();
  const confirmed = receipt.status === "confirmed";
  const [editing, setEditing] = useState(!confirmed);
  const [lines, setLines] = useState(initialLines);
  const [store, setStore] = useState(receipt.store_name ?? "");
  const [date, setDate] = useState(receipt.purchased_at ?? "");
  const [total, setTotal] = useState(receipt.total != null ? String(receipt.total) : "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showImage, setShowImage] = useState(false);

  const included = lines.filter((l) => !l.excluded);
  const sum = included.reduce((s, l) => s + Number(l.line_total || 0), 0);
  const totalNum = total ? Number(total) : null;
  // rounding adjustments and SST make small gaps normal
  const mismatch = totalNum != null && Math.abs(totalNum - sum) > 0.1;
  const matchedIds = new Set(included.map((l) => l.matched_item_id).filter(Boolean));
  const notOnReceipt = useMemo(
    () => items.filter((i) => !matchedIds.has(i.id) && !i.unit_price),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, lines],
  );

  function update(id: string, patch: Partial<ReceiptLine>) {
    setLines((cur) => cur.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }

  async function confirmReceipt() {
    setSaving(true);
    setErr(null);
    try {
      const { error: e1 } = await supabase.from("receipt_lines").upsert(
        lines.map((l) => ({ ...l, line_total: Number(l.line_total) || 0, quantity: Number(l.quantity) || 1 })),
      );
      if (e1) throw e1;
      const { error: e2 } = await supabase.from("receipts").update({
        store_name: store || null, purchased_at: date || null, total: totalNum,
        status: "review",
      }).eq("id", receipt.id);
      if (e2) throw e2;
      const { error: e3 } = await supabase.rpc("confirm_receipt", { p_receipt: receipt.id });
      if (e3) throw e3;
      if (!keepImages && receipt.storage_path) {
        await supabase.storage.from("receipts").remove([receipt.storage_path]);
        await supabase.from("receipts").update({ storage_path: null }).eq("id", receipt.id);
      }
      router.push(`/lists/${receipt.list_id}`);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-box border border-base-300 bg-base-100 grid grid-cols-2 gap-3 p-4">
        <div className="col-span-2">
          <label className="block mb-1 text-sm font-medium text-base-content/70">Store</label>
          <input className="input w-full" value={store} disabled={!editing} onChange={(e) => setStore(e.target.value)} />
        </div>
        <div>
          <label className="block mb-1 text-sm font-medium text-base-content/70">Date</label>
          <input type="date" className="input w-full" value={date} disabled={!editing} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label className="block mb-1 text-sm font-medium text-base-content/70">Receipt total (RM)</label>
          <input inputMode="decimal" className="input w-full tabular-nums" value={total} disabled={!editing}
            onChange={(e) => setTotal(e.target.value)} />
        </div>
      </div>

      <div role="status" className={`alert alert-soft text-sm ${mismatch ? "alert-warning" : "alert-success"}`}>
        <span>Items add up to <b className="tabular-nums">{money(sum)}</b>
        {totalNum != null && (mismatch
          ? <> but the receipt says <b className="tabular-nums">{money(totalNum)}</b>. Check for missed or misread lines.</>
          : <> — matches the receipt total.</>)}
        </span>
      </div>

      <ul className="rounded-box border border-base-300 bg-base-100 divide-y divide-base-300 overflow-hidden">
        {lines.map((l) => (
          <li key={l.id} className={`space-y-2 p-3 ${l.excluded ? "opacity-45" : ""}`}>
            <div className="flex items-center gap-2">
              <span className="text-base-content/60 min-w-0 flex-1 truncate font-mono text-xs">{l.raw_name}</span>
              {editing && (
                <button className="btn btn-ghost btn-xs" onClick={() => update(l.id, { excluded: !l.excluded })}>
                  {l.excluded ? "Include" : "Exclude"}
                </button>
              )}
            </div>
            {l.is_discount ? (
              <div className="flex items-center justify-between text-sm">
                <span className="badge badge-success badge-soft badge-sm">Discount</span>
                <span className="text-primary tabular-nums">{money(l.line_total)}</span>
              </div>
            ) : editing ? (
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <select className="select select-sm w-full"
                  value={l.matched_item_id ?? NEW_ITEM}
                  onChange={(e) => {
                    const v = e.target.value;
                    const item = items.find((i) => i.id === v);
                    update(l.id, v === NEW_ITEM
                      ? { matched_item_id: null, match_score: null }
                      : { matched_item_id: v, item_name: item?.name ?? l.item_name, match_score: 1 });
                  }}>
                  <option value={NEW_ITEM}>➕ Not on list — add as new</option>
                  {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </select>
                <input inputMode="decimal" className="input input-sm w-24 text-right tabular-nums"
                  value={String(l.line_total)} onChange={(e) => update(l.id, { line_total: e.target.value as unknown as number })} />
                {!l.matched_item_id && (
                  <input className="input input-sm col-span-2 w-full" placeholder="Item name"
                    value={l.item_name ?? ""} onChange={(e) => update(l.id, { item_name: e.target.value })} />
                )}
                {Number(l.quantity) !== 1 && (
                  <p className="text-base-content/60 col-span-2 text-xs">
                    {fmtQty(l.quantity)} × {money(l.unit_price)}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between text-sm">
                <span>{l.item_name}{Number(l.quantity) !== 1 && <span className="text-base-content/60"> ×{fmtQty(l.quantity)}</span>}</span>
                <span className="tabular-nums">{money(l.line_total)}</span>
              </div>
            )}
            {editing && !l.is_discount && l.matched_item_id && l.match_score != null && l.match_score < 0.7 && (
              <span className="badge badge-warning badge-soft badge-sm">Unsure match — please check</span>
            )}
          </li>
        ))}
      </ul>

      {editing && notOnReceipt.length > 0 && (
        <p className="text-base-content/60 text-sm">
          Not found on receipt: {notOnReceipt.map((i) => i.name).join(", ")}
        </p>
      )}

      {imageUrl && (
        <div>
          <button className="text-base-content/60 text-sm underline" onClick={() => setShowImage((s) => !s)}>
            {showImage ? "Hide photo" : "Show receipt photo"}
          </button>
          {showImage && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="Receipt" className="mt-2 w-full rounded-xl border border-base-300" />
          )}
        </div>
      )}

      {err && <p className="text-error text-sm">{err}</p>}

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] space-y-2 pb-2">
        {editing ? (
          <>
            <button className="btn btn-primary btn-lg btn-block shadow-lg" disabled={saving} onClick={confirmReceipt}>
              {saving ? "Saving…" : "Confirm & save prices"}
            </button>
            {!confirmed && (
              <div className="grid grid-cols-2 gap-2">
                <button className="btn" onClick={onRescan} disabled={!receipt.storage_path}>Scan again</button>
                <label className="btn cursor-pointer">
                  New photo
                  <input type="file" accept="image/*" className="hidden"
                    onChange={(e) => e.target.files?.[0] && onReplace(e.target.files[0])} />
                </label>
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <p className="text-base-content/60 text-sm">Saved {shortDate(receipt.confirmed_at)}</p>
            <button className="btn" onClick={() => setEditing(true)}>Edit</button>
          </div>
        )}
      </div>
    </div>
  );
}
