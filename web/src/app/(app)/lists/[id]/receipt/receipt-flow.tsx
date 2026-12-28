"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { keepOcrAwake, pingOcr } from "@/lib/ocr-wake";
import { compressReceipt } from "@/lib/image";
import { money, qty as fmtQty, shortDate } from "@/lib/format";
import type { List, ListItem, Receipt, ReceiptLine } from "@/lib/types";
import { formatWeight, parseWeight, perKg } from "@/lib/weight";
import { type Known, itemKey } from "@/lib/item-names";
import { storeKey } from "@/lib/store-names";
import { NameSuggestInput } from "@/components/name-suggest-input";
import { DatePicker } from "@/components/date-picker";
import { Field, FieldLabel } from "@/components/ui/field";
import { type PushPrefs, type PushState, getPrefs, pushState, setPrefs } from "@/lib/push-client";
import {
  attachReceiptPhotos, categoriseReceiptItems, checkReceiptBudget, discardEmptyTrip, prepareReceiptUpload, removeReceiptPhotos,
  startTripFromReceipt,
} from "../../../../actions";
import { type Unbought, UnboughtDialog } from "../unbought-dialog";
import { AlertTriangle, Bell, BellRing, Camera, CheckCircle2, ChevronLeft, Hourglass, ImageIcon, Loader2, Plus, RefreshCw, ScanLine, Weight, X } from "lucide-react";
import { toast } from "sonner";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

interface Props {
  /** null when starting from a receipt (an unplanned trip): the trip is made when the photo is picked */
  list: List | null;
  items: ListItem[];
  initialReceipt: Receipt | null;
  initialLines: ReceiptLine[];
  /** the receipt's photos, top to bottom (signed links) */
  imageUrls: string[];
  keepImages: boolean;
  /** itemKey()s of items this household has bought by weight before */
  weighedNames: string[];
  /** names the household already uses, suggested when typing an item's name */
  known: Known[];
}

type Phase = "idle" | "compressing" | "uploading" | "waking" | "sending";
const PHASE_TEXT: Record<Phase, string> = {
  idle: "",
  compressing: "Preparing photo…",
  uploading: "Uploading…",
  waking: "Waking up the receipt reader (can take a minute or two after a quiet spell)…",
  sending: "Handing the receipt over…",
};

/** Matches OCR_STUCK_AFTER_MS on the server: after this, offer to send the photo again. */
const STUCK_AFTER_MS = 30 * 60 * 1000;

async function wakeOcr(onTick: (s: number) => void): Promise<boolean> {
  const started = Date.now();
  // free server: a cold start can take a couple of minutes. Each call waits up to ~50 s for it;
  // if Render is refusing wake-ups (too many, too fast), give it half a minute before asking again
  const tick = setInterval(() => onTick(Math.round((Date.now() - started) / 1000)), 1000);
  try {
    while (Date.now() - started < 360_000) {
      let limited = false;
      try {
        const r = await fetch("/api/ocr/wake", { cache: "no-store" });
        const body = r.ok ? ((await r.json()) as { ready?: boolean; limited?: boolean }) : {};
        if (body.ready) return true;
        limited = !!body.limited;
      } catch { /* keep trying */ }
      await new Promise((res) => setTimeout(res, limited ? 30_000 : 4000));
    }
  } finally {
    clearInterval(tick);
  }
  return false;
}

function minutesSince(iso: string | null, now: number): number {
  return iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000)) : 0;
}

export function ReceiptFlow({ list: initialList, items, initialReceipt, initialLines, imageUrls, keepImages, weighedNames, known }: Props) {
  const [list, setList] = useState(initialList);
  // set when this screen created the trip: once the receipt is being read, move to the trip's own
  // receipt page so a refresh (or reopening the app) finds it
  const createdTrip = useRef<string | null>(null);
  const supabase = createClient();
  const router = useRouter();
  const [receipt, setReceipt] = useState(initialReceipt);
  const [phase, setPhase] = useState<Phase>("idle");
  const [waited, setWaited] = useState(0);
  const [error, setError] = useState<string | null>(initialReceipt?.status === "failed" ? initialReceipt.error : null);
  const [preview, setPreview] = useState<string | null>(null);
  // photos picked but not sent yet: a long receipt can be taken in parts, top to bottom
  const [parts, setParts] = useState<{ file: File; url: string }[]>([]);
  const [now, setNow] = useState(() => Date.now());
  // after confirming: items still unticked on the trip. Kept here, not in the editor, which is
  // remounted when the "confirmed" update arrives and would lose the dialog.
  const [unbought, setUnbought] = useState<Unbought[] | null>(null);

  // server data is the source of truth after router.refresh()
  const [prevInitial, setPrevInitial] = useState(initialReceipt);
  if (prevInitial !== initialReceipt) {
    setPrevInitial(initialReceipt);
    setReceipt(initialReceipt);
    if (initialReceipt?.status === "failed") setError(initialReceipt.error);
  }

  // Wake the OCR server as soon as this screen opens, and keep it awake while it waits for the
  // photo: people often finish shopping, drive home, and only then scan the receipt. (While a
  // receipt is being read, the OCR server keeps itself awake.)
  const awaitingPhoto = receipt?.status !== "confirmed" && receipt?.status !== "processing";
  useEffect(() => (awaitingPhoto ? keepOcrAwake() : undefined), [awaitingPhoto]);

  // the result arrives in the background: listen for this receipt changing
  const receiptId = receipt?.id;
  const status = useRef(receipt?.status);
  useEffect(() => { status.current = receipt?.status; }, [receipt?.status]);
  useEffect(() => {
    if (!receiptId) return;
    const apply = (next: Receipt) => {
      let changed = false;
      setReceipt((cur) => {
        if (cur?.status === next.status) return cur;
        changed = true;
        if (cur?.status === "processing" && next.status === "review") toast.success("Receipt read — ready to review");
        if (cur?.status === "processing" && next.status === "failed") toast.error("Couldn't read the receipt");
        return next;
      });
      if (!changed) return;
      if (next.status === "failed") setError(next.error);
      if (next.status === "review" || next.status === "failed") router.refresh();
    };
    const channel = supabase
      .channel(`receipt:${receiptId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "receipts", filter: `id=eq.${receiptId}` },
        (payload: RealtimePostgresChangesPayload<Receipt>) => apply(payload.new as Receipt))
      .subscribe();

    // An iPhone freezes the app in the background, and a change sent meanwhile never arrives: ask
    // again when the app is back on screen (and now and then, in case the connection dropped).
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const { data } = await supabase.from("receipts").select("*").eq("id", receiptId).maybeSingle();
      if (data) apply(data as Receipt);
      else router.refresh(); // the list (and its receipt) was deleted: the page sends you to Lists
    };
    const t = setInterval(() => { if (status.current === "processing") check(); }, 20_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, [receiptId, supabase, router]);

  // tick the "waiting for N min" counter while a receipt is being read
  const processing = receipt?.status === "processing";
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [processing]);

  async function scan(id: string) {
    setError(null);
    setPhase("waking");
    setWaited(0);
    if (!(await wakeOcr(setWaited))) {
      setPhase("idle");
      setError("The receipt reader didn't wake up. Check the OCR service on Render is running, then try again.");
      return;
    }
    setPhase("sending");
    let res: Response | null = null;
    let body: { error?: string; waking?: boolean } = {};
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 20_000)); // don't pile up wake-ups
      res = await fetch(`/api/receipts/${id}/scan`, { method: "POST" });
      body = await res.json().catch(() => ({}));
      if (res.ok || !body.waking) break; // only a still-waking server is worth retrying
    }
    setPhase("idle");
    if (!res?.ok) {
      setError(body.error ?? "Couldn't send the receipt to the reader");
      return;
    }
    const queuedAt = new Date().toISOString();
    setNow(Date.now());
    setReceipt((r) => (r ? { ...r, status: "processing", error: null, ocr_queued_at: queuedAt } : r));
    if (createdTrip.current) router.replace(`/lists/${createdTrip.current}/receipt`);
    else router.refresh();
  }

  // photo uploaded earlier but never handed over (app closed while waking up): pick it up again
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !initialReceipt || initialReceipt.status !== "uploaded" || !initialReceipt.storage_path) return;
    resumed.current = true;
    scan(initialReceipt.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReceipt]);

  function addPart(file: File) {
    setError(null);
    setParts((cur) => (cur.length >= MAX_PARTS ? cur : [...cur, { file, url: URL.createObjectURL(file) }]));
  }

  function removePart(i: number) {
    setParts((cur) => {
      URL.revokeObjectURL(cur[i].url);
      return cur.filter((_, j) => j !== i);
    });
  }

  /** Upload the picked photo(s) (top to bottom) and hand them to the reader as one receipt. */
  async function sendParts() {
    const picked = parts;
    if (!picked.length) return;
    let stored = false; // the photo(s) are saved: from here on, the trip is kept whatever happens
    setError(null);
    setPreview(picked[0].url);
    try {
      setPhase("compressing");
      const blobs = [];
      for (const p of picked) blobs.push(await compressReceipt(p.file));

      setPhase("uploading");
      let trip = list;
      if (!trip) {
        const res = await startTripFromReceipt();
        if ("error" in res) throw new Error(res.error);
        trip = res.list;
        setList(trip);
        createdTrip.current = trip.id;
      }
      let r = receipt;
      if (!r) {
        const { data, error } = await supabase
          .from("receipts")
          .insert({ household_id: trip.household_id, list_id: trip.id })
          .select("*")
          .single();
        if (error) throw error;
        r = data as Receipt;
      }
      // Cloudflare R2: the phone uploads straight to it with links from the server. Without R2
      // set up, Supabase Storage as before. Part 1 keeps the plain name; parts 2.. get -2, -3, …
      const targets = await prepareReceiptUpload(r.id, blobs.length);
      if (targets && "error" in targets) throw new Error(targets.error);
      let paths: string[];
      if (targets) {
        for (let i = 0; i < blobs.length; i++) {
          const res = await fetch(targets[i].url, { method: "PUT", body: blobs[i], headers: { "content-type": "image/jpeg" } });
          if (!res.ok) throw new Error(`Couldn't upload the photo (${res.status})`);
        }
        paths = targets.map((t) => t.path);
      } else {
        paths = blobs.map((_, i) => `${trip.household_id}/${r.id}${i === 0 ? "" : `-${i + 1}`}.jpg`);
        for (let i = 0; i < blobs.length; i++) {
          const { error: upErr } = await supabase.storage
            .from("receipts")
            .upload(paths[i], blobs[i], { contentType: "image/jpeg", upsert: true });
          if (upErr) throw upErr;
        }
      }
      // save where they are; older photos no longer used (fewer parts, or the old store) are deleted
      const attached = await attachReceiptPhotos(r.id, paths);
      if ("error" in attached) throw new Error(attached.error);
      stored = true;
      setReceipt(attached.receipt);
      setParts([]);
      resumed.current = true;
      await scan(r.id);
    } catch (e) {
      // this screen made the trip and the photo never got stored: don't leave an empty trip behind
      if (createdTrip.current && !stored) {
        await discardEmptyTrip(createdTrip.current).catch(() => {});
        createdTrip.current = null;
        setList(null);
        setReceipt(null);
      }
      setPhase("idle");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const busy = phase !== "idle";
  const picking = !busy && parts.length > 0;
  const showReview = !busy && !picking && receipt && (receipt.status === "review" || receipt.status === "confirmed") && initialLines.length > 0;
  const waitedMin = minutesSince(receipt?.ocr_queued_at ?? null, now);
  const stuck = processing && receipt?.ocr_queued_at != null && now - new Date(receipt.ocr_queued_at).getTime() > STUCK_AFTER_MS;

  return (
    <main className="px-4 pt-4">
      <header className="mb-4 flex items-start gap-1">
        <Link href={list ? `/lists/${list.id}` : "/"} aria-label="Back" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-ml-2 shrink-0")}>
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0 pt-1">
          <h1 className="truncate text-xl font-semibold tracking-tight">Receipt</h1>
          <p className="text-muted-foreground truncate text-sm">{list ? list.title : "Bought without a list"}</p>
        </div>
      </header>

      {busy && (
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-6 text-center">
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="max-h-48 rounded-lg object-contain opacity-60" />
            )}
            <Loader2 className="text-muted-foreground size-8 animate-spin" />
            <p className="text-sm">{PHASE_TEXT[phase]}{phase === "waking" && waited > 0 ? ` ${waited}s` : ""}</p>
            {phase === "waking" && (
              <p className="text-muted-foreground text-xs">Keep this page open until reading starts — then you can leave.</p>
            )}
          </CardContent>
        </Card>
      )}

      {!busy && processing && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
            {stuck ? <AlertTriangle className="text-muted-foreground size-8" /> : <Hourglass className="text-muted-foreground size-8 animate-pulse" />}
            <div>
              <p className="font-medium">{stuck ? "This is taking unusually long" : "Reading your receipt in the background"}</p>
              <p className="text-muted-foreground mt-1 text-sm">
                {stuck
                  ? "The reader may have restarted and lost it. Send the same photo again — nothing is lost."
                  : "The free server is slow, so this can take several minutes. You can leave this page or close the app — the receipt will be ready to review here."}
              </p>
              {waitedMin > 0 && <p className="text-muted-foreground mt-2 text-xs">Waiting {waitedMin} min</p>}
            </div>
            {stuck && receipt && (
              <Button variant="outline" onClick={() => scan(receipt.id)}><RefreshCw /> Send again</Button>
            )}
            {!stuck && <NotifyMe />}
          </CardContent>
        </Card>
      )}

      {!busy && !processing && error && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle />
          <AlertDescription>
            <p>{error}</p>
            {receipt?.storage_path && (
              <Button size="sm" variant="outline" className="mt-3 text-foreground" onClick={() => scan(receipt.id)}>
                <RefreshCw /> Try again
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {picking && (
        <PartsPicker parts={parts} onAdd={addPart} onRemove={removePart} onSend={sendParts} />
      )}

      {!busy && !picking && !processing && !showReview && (
        <Uploader onFile={addPart} hasImage={Boolean(receipt?.storage_path)} />
      )}

      {showReview && receipt && (
        <ReviewEditor
          key={`${receipt.status}-${initialLines[0]?.id}`}
          receipt={receipt}
          initialLines={initialLines}
          items={items}
          imageUrls={imageUrls}
          keepImages={keepImages}
          weighedNames={weighedNames}
          known={known}
          plannedStore={list?.store_name ?? null}
          onRescan={() => scan(receipt.id)}
          onReplace={addPart}
          onUnbought={setUnbought}
        />
      )}
      {unbought && receipt?.list_id && (
        <UnboughtDialog householdId={receipt.household_id} listId={receipt.list_id} items={unbought}
          onClose={() => { router.push(`/lists/${receipt.list_id}`); router.refresh(); }}
          onMoved={(id) => router.push(`/lists/${id}`)} />
      )}
    </main>
  );
}

/**
 * While a receipt is being read: offer to notify this device when it's done. Hidden where
 * notifications can't work (a Safari tab on iPhone, blocked, unsupported browser).
 */
function NotifyMe() {
  const [state, setState] = useState<PushState | null>(null);
  const [prefs, setLocal] = useState<PushPrefs | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    (async () => {
      const s = await pushState();
      setLocal(s === "on" ? await getPrefs() : null);
      setState(s);
    })();
  }, []);

  if (state === "on" && prefs?.receipts) {
    return (
      <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
        <BellRing className="size-4" /> You&apos;ll get a notification when it&apos;s ready.
      </p>
    );
  }
  // hidden where it can't work: a Safari tab on iPhone, blocked, unsupported browser
  if (state !== "off" && state !== "on") return null;
  return (
    <Button variant="outline" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        // receipts only: the other kinds stay as they were (Settings → Notifications)
        const next = { receipts: true, lists: prefs?.lists ?? false, budget: prefs?.budget ?? false, updates: prefs?.updates ?? false };
        const s = await setPrefs(next);
        setState(s);
        setLocal(s === "on" ? next : null);
        if (s === "denied") toast.error("Notifications are blocked. You can allow them in your phone's Settings.");
      } catch (e) {
        toast.error(`Couldn't turn on notifications: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setBusy(false);
      }
    }}>
      {busy ? <><Loader2 className="animate-spin" /> Turning on…</> : <><Bell /> Notify me when it&apos;s ready</>}
    </Button>
  );
}

/** A file input styled as a shadcn button (label so iOS opens camera/library) */
function FileButton({ children, onFile, capture, variant = "default", size = "lg" }: {
  children: React.ReactNode; onFile: (f: File) => void; capture?: boolean;
  variant?: "default" | "outline"; size?: "default" | "lg";
}) {
  return (
    // tapping to take/choose the photo: wake the reader while the camera is open
    <label className={cn(buttonVariants({ variant, size }), "w-full cursor-pointer")} onClick={pingOcr}>
      {children}
      <input type="file" accept="image/*" capture={capture ? "environment" : undefined} className="sr-only"
        onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    </label>
  );
}

/** Up to this many photos for one long receipt (matches the reader and the database). */
const MAX_PARTS = 4;

/**
 * The photo(s) picked, before reading. A receipt too long for one clear photo is taken in
 * parts, top to bottom, each overlapping the last by a few lines; they're read as one receipt.
 */
function PartsPicker({ parts, onAdd, onRemove, onSend }: {
  parts: { file: File; url: string }[];
  onAdd: (f: File) => void;
  onRemove: (i: number) => void;
  onSend: () => void;
}) {
  return (
    <Card>
      <CardContent className="space-y-4">
        <div>
          <p className="font-medium">{parts.length > 1 ? `${parts.length} photos of one receipt` : "Your receipt photo"}</p>
          <p className="text-muted-foreground mt-0.5 text-sm">
            Receipt too long for one clear photo? Add the next part, top to bottom, overlapping the last photo by a few lines.
          </p>
        </div>
        <ol className="grid grid-cols-2 gap-2">
          {parts.map((p, i) => (
            <li key={p.url} className="bg-muted relative aspect-[3/4] overflow-hidden rounded-lg border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Part ${i + 1}`} className="size-full object-cover object-top" />
              {parts.length > 1 && (
                <span className="bg-background/90 absolute bottom-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium">
                  Part {i + 1}
                </span>
              )}
              <button type="button" aria-label={`Remove part ${i + 1}`} onClick={() => onRemove(i)}
                className="bg-background/90 absolute top-1.5 right-1.5 flex size-8 items-center justify-center rounded-full border">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ol>
        <div className="grid gap-2">
          <Button size="lg" onClick={onSend}>
            <ScanLine /> {parts.length > 1 ? `Read receipt (${parts.length} photos)` : "Read receipt"}
          </Button>
          {parts.length < MAX_PARTS && (
            <FileButton onFile={onAdd} variant="outline"><Plus /> Add next part</FileButton>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Uploader({ onFile, hasImage }: { onFile: (f: File) => void; hasImage: boolean }) {
  return (
    <Card>
      <CardContent className="text-center">
        <div className="bg-muted mx-auto mb-3 flex size-12 items-center justify-center rounded-full">
          <Camera className="size-5" />
        </div>
        <p className="mb-1 font-medium">{hasImage ? "Upload a clearer photo" : "Scan your receipt"}</p>
        <p className="text-muted-foreground mb-5 text-sm">
          Lay it flat in good light and fit the whole receipt in the photo. Items and prices are detected automatically.
        </p>
        <div className="grid gap-2">
          <FileButton onFile={onFile} capture><Camera /> Take photo</FileButton>
          <FileButton onFile={onFile} variant="outline"><ImageIcon /> Choose from library</FileButton>
        </div>
      </CardContent>
    </Card>
  );
}

const NEW_ITEM = "__new__";

function ReviewEditor({ receipt, initialLines, items, imageUrls, keepImages, weighedNames, known, plannedStore, onRescan, onReplace, onUnbought }: {
  receipt: Receipt; initialLines: ReceiptLine[]; items: ListItem[]; imageUrls: string[];
  keepImages: boolean; weighedNames: string[]; known: Known[]; plannedStore: string | null;
  onRescan: () => void; onReplace: (f: File) => void;
  /** confirmed, and these items on the trip were never ticked */
  onUnbought: (items: Unbought[]) => void;
}) {
  const supabase = createClient();
  const router = useRouter();
  const confirmed = receipt.status === "confirmed";
  const [editing, setEditing] = useState(!confirmed);
  const [lines, setLines] = useState(initialLines);
  const [store, setStore] = useState(receipt.store_name ?? plannedStore ?? ""); // reader found none: the planned store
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

  // Sold by weight: the weight row opens by itself for lines the receipt weighed and for items
  // bought by weight before (so "Bawang merah" asks for its weight every time once it's been
  // entered once); any other line can open it with the scale button.
  const weighed = useMemo(() => new Set(weighedNames), [weighedNames]);
  const [weightOpen, setWeightOpen] = useState<Record<string, boolean>>({});
  const [weightText, setWeightText] = useState<Record<string, string>>({});
  const nameOf = (l: ReceiptLine) =>
    itemKey(l.item_name || items.find((i) => i.id === l.matched_item_id)?.name || l.raw_name);
  const showWeight = (l: ReceiptLine) =>
    !l.is_discount && (weightOpen[l.id] ?? (l.unit === "kg" || weighed.has(nameOf(l))));

  function setWeight(l: ReceiptLine, text: string) {
    setWeightText((cur) => ({ ...cur, [l.id]: text }));
    const kg = parseWeight(text);
    if (kg) {
      update(l.id, { unit: "kg", quantity: kg, unit_price: perKg(Number(l.line_total) || 0, kg) });
      return;
    }
    // no (valid) weight: back to a per-item price, as it was scanned
    const orig = initialLines.find((o) => o.id === l.id);
    update(l.id, orig && orig.unit !== "kg"
      ? { unit: null, quantity: orig.quantity, unit_price: orig.unit_price }
      : { unit: null, quantity: 1, unit_price: null });
  }

  function setPrice(l: ReceiptLine, text: string) {
    const kg = l.unit === "kg" ? Number(l.quantity) : 0;
    update(l.id, { line_total: text as unknown as number, ...(kg > 0 ? { unit_price: perKg(Number(text) || 0, kg) } : {}) });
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
      // the store was corrected: remember what this receipt's store line means, for next time
      const finalStore = store.trim().slice(0, 40);
      if (receipt.store_raw && finalStore && finalStore !== (receipt.store_name ?? "")) {
        await supabase.from("store_aliases").upsert({
          household_id: receipt.household_id, receipt_key: storeKey(receipt.store_raw),
          store_name: finalStore, updated_at: new Date().toISOString(),
        });
      }
      // lines that weren't on the list became new items: give them categories (best effort)
      await categoriseReceiptItems(receipt.id,
        lines.filter((l) => !l.matched_item_id && !l.excluded && !l.is_discount).map((l) => l.id)).catch(() => {});
      if (!keepImages && receipt.storage_path) await removeReceiptPhotos(receipt.id);
      // did this receipt take the month to 80% or 100% of its budget? (best effort)
      const budget = await checkReceiptBudget(receipt.id).catch(() => null);
      if (budget) toast.warning(budget.title, { description: budget.body, duration: 8000 });
      // anything still unticked wasn't bought: offer to start the next list with it
      const { data: left } = receipt.list_id
        ? await supabase.from("list_items").select("id, name, quantity, unit")
          .eq("list_id", receipt.list_id).eq("checked", false).order("position")
        : { data: null };
      if (left?.length) {
        onUnbought(left as Unbought[]);
        return; // the receipt is saved; the dialog decides where to go next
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
      <Card>
        <CardContent className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-2">
            <Label htmlFor="store">Store</Label>
            <Input id="store" value={store} disabled={!editing} onChange={(e) => setStore(e.target.value)} />
            {/* the receipt's store becomes the trip's store on confirm; point out when it isn't the plan */}
            {editing && plannedStore && store.trim() && store.trim().toLowerCase() !== plannedStore.trim().toLowerCase() && (
              <p className="text-muted-foreground text-xs">
                Planned for {plannedStore}.{" "}
                <button type="button" className="text-foreground font-medium underline underline-offset-2"
                  onClick={() => setStore(plannedStore)}>
                  Use {plannedStore}
                </button>
              </p>
            )}
          </div>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor="date">Date</FieldLabel>
            <DatePicker id="date" value={date} disabled={!editing} onChange={setDate} />
          </Field>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor="total">Total (RM)</FieldLabel>
            <Input id="total" inputMode="decimal" className="tabular-nums" value={total} disabled={!editing}
              onChange={(e) => setTotal(e.target.value)} />
          </Field>
        </CardContent>
      </Card>

      <Alert role="status" className={cn(mismatch && "border-amber-500/40 bg-amber-500/5 text-amber-900 dark:text-amber-200")}>
        {mismatch ? <AlertTriangle /> : <CheckCircle2 />}
        <AlertDescription className={cn(mismatch && "text-inherit")}>
          <span>Items add up to <b className="tabular-nums">{money(sum)}</b>
          {totalNum != null && (mismatch
            ? <> but the receipt says <b className="tabular-nums">{money(totalNum)}</b>. Check for missed or misread lines.</>
            : <> — matches the receipt total.</>)}
          </span>
        </AlertDescription>
      </Alert>

      <ul className="overflow-hidden rounded-xl border bg-card divide-y">
        {lines.map((l) => (
          <li key={l.id} className={cn("space-y-2 p-3 transition-opacity", l.excluded && "opacity-50")}>
            <div className="flex items-center gap-2">
              {editing && (
                <Checkbox checked={!l.excluded} onCheckedChange={() => update(l.id, { excluded: !l.excluded })}
                  aria-label={`Include ${l.raw_name}`} />
              )}
              <span className="text-muted-foreground min-w-0 flex-1 truncate font-mono text-xs">{l.raw_name}</span>
            </div>
            {l.is_discount ? (
              <div className="flex items-center justify-between text-sm">
                <Badge variant="secondary">Discount</Badge>
                <span className="tabular-nums text-emerald-600 dark:text-emerald-400">{money(l.line_total)}</span>
              </div>
            ) : editing ? (
              <div className="grid grid-cols-[1fr_auto_auto] gap-2">
                {/* a trip started from the receipt has no list to match against: just the name */}
                {items.length === 0 ? (
                  <NameSuggestInput placeholder="Item name" aria-label={`Name for ${l.raw_name}`} known={known}
                    value={l.item_name ?? ""} onChange={(v) => update(l.id, { item_name: v })} />
                ) : (
                <NativeSelect className="w-full min-w-0" aria-label={`Match for ${l.raw_name}`}
                  value={l.matched_item_id ?? NEW_ITEM}
                  onChange={(e) => {
                    const v = e.target.value;
                    const item = items.find((i) => i.id === v);
                    update(l.id, v === NEW_ITEM
                      ? { matched_item_id: null, match_score: null }
                      : { matched_item_id: v, item_name: item?.name ?? l.item_name, match_score: 1 });
                  }}>
                  <NativeSelectOption value={NEW_ITEM}>+ Not on list — add as new</NativeSelectOption>
                  {items.map((i) => <NativeSelectOption key={i.id} value={i.id}>{i.name}</NativeSelectOption>)}
                </NativeSelect>
                )}
                <Input inputMode="decimal" className="w-24 text-right tabular-nums" aria-label="Price"
                  value={String(l.line_total)} onChange={(e) => setPrice(l, e.target.value)} />
                <Button type="button" size="icon" variant={showWeight(l) ? "secondary" : "ghost"}
                  className={cn(!showWeight(l) && "text-muted-foreground")}
                  aria-label="Sold by weight" aria-pressed={showWeight(l)}
                  onClick={() => {
                    const open = !showWeight(l);
                    setWeightOpen((cur) => ({ ...cur, [l.id]: open }));
                    if (!open) setWeight(l, "");
                  }}>
                  <Weight />
                </Button>
                {!l.matched_item_id && items.length > 0 && (
                  <NameSuggestInput className="col-span-3" placeholder="Item name" aria-label="Item name" known={known}
                    value={l.item_name ?? ""} onChange={(v) => update(l.id, { item_name: v })} />
                )}
                {showWeight(l) && (
                  <div className="col-span-3 flex items-center gap-2">
                    <Label htmlFor={`weight-${l.id}`} className="text-muted-foreground shrink-0 font-normal">Weight (kg)</Label>
                    <Input id={`weight-${l.id}`} inputMode="decimal" placeholder="0.385" className="w-24 text-right tabular-nums"
                      value={weightText[l.id] ?? (l.unit === "kg" ? String(Number(l.quantity)) : "")}
                      onChange={(e) => setWeight(l, e.target.value)} />
                    <span className="text-muted-foreground min-w-0 flex-1 text-right text-xs tabular-nums">
                      {l.unit === "kg" && l.unit_price != null
                        // typed in grams ("385g"): show what it was read as
                        ? `${/[a-z]/i.test(weightText[l.id] ?? "") ? `${formatWeight(l.quantity)} · ` : ""}${money(l.unit_price)}/kg`
                        : "From the price sticker"}
                    </span>
                  </div>
                )}
                {Number(l.quantity) !== 1 && l.unit !== "kg" && (
                  <p className="text-muted-foreground col-span-3 text-xs">
                    {fmtQty(l.quantity)} × {money(l.unit_price)}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between text-sm">
                <span>
                  {l.item_name}
                  {l.unit === "kg"
                    ? <span className="text-muted-foreground"> · {formatWeight(l.quantity)} at {money(l.unit_price)}/kg</span>
                    : Number(l.quantity) !== 1 && <span className="text-muted-foreground"> ×{fmtQty(l.quantity)}</span>}
                </span>
                <span className="tabular-nums">{money(l.line_total)}</span>
              </div>
            )}
            {editing && !l.is_discount && l.matched_item_id && l.match_score != null && l.match_score < 0.7 && (
              <Badge variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-400">
                Unsure match — please check
              </Badge>
            )}
          </li>
        ))}
      </ul>

      {editing && notOnReceipt.length > 0 && (
        <p className="text-muted-foreground text-sm">
          Not found on receipt: {notOnReceipt.map((i) => i.name).join(", ")}
        </p>
      )}

      {imageUrls.length > 0 && (
        <div>
          <Button variant="link" className="text-muted-foreground h-auto px-0" onClick={() => setShowImage((s) => !s)}>
            {showImage ? (imageUrls.length > 1 ? "Hide photos" : "Hide photo")
              : imageUrls.length > 1 ? `Show receipt photos (${imageUrls.length})` : "Show receipt photo"}
          </Button>
          {showImage && imageUrls.map((url, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={url} src={url} alt={imageUrls.length > 1 ? `Receipt, part ${i + 1}` : "Receipt"}
              className="mt-2 w-full rounded-xl border" />
          ))}
        </div>
      )}

      {err && <p className="text-destructive text-sm">{err}</p>}

      <div className="sticky bottom-[calc(var(--nav-total)+0.5rem)] space-y-2 pb-2">
        {editing ? (
          <>
            <Button size="lg" className="w-full shadow-lg" disabled={saving} onClick={confirmReceipt}>
              {saving && <Loader2 className="animate-spin" />}
              {saving ? "Saving…" : "Confirm & save prices"}
            </Button>
            {!confirmed && (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" className="bg-background" onClick={onRescan} disabled={!receipt.storage_path}>
                  <RefreshCw /> Scan again
                </Button>
                <FileButton onFile={onReplace} variant="outline" size="default"><Camera /> New photo</FileButton>
              </div>
            )}
          </>
        ) : (
          // frosted bar: stays readable while the receipt lines scroll underneath it
          <div className="flex items-center justify-between gap-2 rounded-xl border bg-background/80 py-2 pr-2 pl-4 shadow-lg backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
            <p className="text-sm">
              <span className="text-muted-foreground">Saved </span>
              <span className="font-medium">{shortDate(receipt.confirmed_at)}</span>
            </p>
            <Button variant="outline" onClick={() => setEditing(true)}>Edit</Button>
          </div>
        )}
      </div>
    </div>
  );
}
