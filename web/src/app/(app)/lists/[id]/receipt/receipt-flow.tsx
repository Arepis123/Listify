"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { keepOcrAwake, pingOcr } from "@/lib/ocr-wake";
import { compressReceipt } from "@/lib/image";
import { money, qty as fmtQty, shortDate } from "@/lib/format";
import type { List, ListItem, Receipt, ReceiptLine } from "@/lib/types";
import { formatWeight, parseWeight, perKg } from "@/lib/weight";
import { type Known, itemKey } from "@/lib/item-names";
import { storeKey } from "@/lib/store-names";
import { isScanned, isWaiting, nextReceipt, sameReceipt } from "@/lib/trip-receipts";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { NameSuggestInput } from "@/components/name-suggest-input";
import { DatePicker } from "@/components/date-picker";
import { Field, FieldLabel } from "@/components/ui/field";
import { type PushPrefs, type PushState, getPrefs, pushState, setPrefs } from "@/lib/push-client";
import {
  attachReceiptPhotos, categoriseReceiptItems, checkReceiptBudget, discardEmptyTrip, prepareReceiptUpload, removeReceipt,
  removeReceiptPhotos, startTripFromReceipt,
} from "../../../../actions";
import { type Unbought, UnboughtDialog } from "../unbought-dialog";
import { AlertTriangle, Bell, BellRing, Camera, Check, CheckCircle2, ChevronLeft, Hourglass, ImageIcon, Loader2, Plus, Receipt as ReceiptIcon, RefreshCw, ScanLine, Trash2, Weight, X } from "lucide-react";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

/** One of the trip's receipts, as the server has it (photos: signed links, top to bottom). */
export interface TripReceipt {
  receipt: Receipt;
  lines: ReceiptLine[];
  imageUrls: string[];
}

interface Props {
  /** null when starting from a receipt (an unplanned trip): the trip is made when the photo is picked */
  list: List | null;
  items: ListItem[];
  /** oldest first: that's their number */
  receipts: TripReceipt[];
  keepImages: boolean;
  /** itemKey()s of items this household has bought by weight before */
  weighedNames: string[];
  /** names the household already uses, suggested when typing an item's name */
  known: Known[];
}

type Phase = "compressing" | "uploading" | "waking" | "sending";
const PHASE_TEXT: Record<Phase, string> = {
  compressing: "Preparing photo…",
  uploading: "Uploading…",
  waking: "Waking up the receipt reader (can take a minute or two after a quiet spell)…",
  sending: "Handing the receipt over…",
};

/** A photo picked but not sent yet */
interface Photo { file: File; url: string }

/** Where a receipt that's being added is kept, next to the ids of the ones there are */
const NEW = "new";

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

/** Hand a receipt's photo(s) to the reader. Returns what went wrong, or null. */
async function handOver(id: string): Promise<string | null> {
  let body: { error?: string; waking?: boolean } = {};
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 20_000)); // don't pile up wake-ups
      const res = await fetch(`/api/receipts/${id}/scan`, { method: "POST" });
      body = await res.json().catch(() => ({}));
      if (res.ok) return null;
      if (!body.waking) break; // only a still-waking server is worth retrying
    }
  } catch {
    return "No connection. The photo is saved: try again when you're back online.";
  }
  return body.error ?? "Couldn't send the receipt to the reader";
}

function minutesSince(iso: string | null, now: number): number {
  return iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000)) : 0;
}

/** What a receipt says: its items on the list (ids, joined) and what it came to. */
interface Filled { items: string; amount: number }

function filledIn(lines: ReceiptLine[], total: number | null): Filled {
  const included = lines.filter((l) => !l.excluded);
  return {
    items: included.map((l) => l.matched_item_id).filter(Boolean).join(" "),
    // the printed total, else its lines added up
    amount: total != null && Number.isFinite(Number(total)) ? Number(total)
      : included.reduce((s, l) => s + (Number(l.line_total) || 0), 0),
  };
}

/**
 * A trip's receipts: usually one, sometimes several (paid in two goes, or at two counters). Each is
 * photographed, read, checked and confirmed on its own; the trip's prices are all of them together.
 */
export function ReceiptFlow({ list: initialList, items, receipts: loaded, keepImages, weighedNames, known }: Props) {
  const [list, setList] = useState(initialList);
  // set when this screen created the trip: once the receipt is being read, move to the trip's own
  // receipt page so a refresh (or reopening the app) finds it
  const createdTrip = useRef<string | null>(null);
  const supabase = createClient();
  const router = useRouter();
  // where each receipt is at right now. Its lines and photos come from the server (`loaded`)
  const [receipts, setReceipts] = useState(() => loaded.map((l) => l.receipt));
  // ?r= asks for one of them (a notification, Spending), ?add=1 to add one; otherwise the one
  // there's something to do for
  const params = useSearchParams();
  const wanted = params.get("add") ? NEW : params.get("r");
  // null: nothing here yet, so one that's sent from another phone is shown when it arrives
  const [view, setView] = useState<string | null>(wanted ?? nextReceipt(receipts)?.id ?? null);
  // photos picked but not sent yet, by receipt (NEW can hold several receipts). A long receipt can
  // be taken in parts, top to bottom.
  const [drafts, setDrafts] = useState<Record<string, Photo[][]>>({});
  const [sending, setSending] = useState<
    { at: string; ids: string[]; phase: Phase; waited: number; preview?: string; count?: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [now, setNow] = useState(() => Date.now());
  // what's filled in on each receipt right now, saved or not: the others go by it too
  const [filled, setFilled] = useState<Record<string, Filled>>({});
  // after confirming: items still unticked on the trip. Kept here, not in the editor, which is
  // remounted when the "confirmed" update arrives and would lose the dialog.
  const [unbought, setUnbought] = useState<Unbought[] | null>(null);

  // server data is the source of truth after router.refresh()
  const [prevLoaded, setPrevLoaded] = useState(loaded);
  if (prevLoaded !== loaded) {
    setPrevLoaded(loaded);
    setReceipts(loaded.map((l) => l.receipt));
  }
  // another one asked for while this screen is open (a notification tapped)
  const [prevWanted, setPrevWanted] = useState(wanted);
  if (prevWanted !== wanted) {
    setPrevWanted(wanted);
    if (wanted) setView(wanted);
  }
  // asked once: from here on the tabs decide, also after a reload
  useEffect(() => { if (wanted) window.history.replaceState(null, "", window.location.pathname); }, [wanted]);

  // the latest state, for what runs in the background
  const live = useRef({ receipts, drafts, sending });
  useEffect(() => { live.current = { receipts, drafts, sending }; }, [receipts, drafts, sending]);
  function change(fn: (cur: Receipt[]) => Receipt[]) {
    live.current.receipts = fn(live.current.receipts);
    setReceipts(live.current.receipts);
  }
  const put = (next: Receipt) => change((cur) =>
    cur.some((r) => r.id === next.id) ? cur.map((r) => (r.id === next.id ? next : r)) : [...cur, next]);
  const setError = (id: string, text?: string) => setErrors((cur) => ({ ...cur, [id]: text }));

  const shown = receipts.filter(isScanned);
  const current = view === NEW ? null : shown.find((r) => r.id === view) ?? nextReceipt(shown);
  const at = current?.id ?? NEW;
  const several = shown.length > 1;
  /** null until it's read */
  const contents = ({ receipt, lines }: TripReceipt): Filled | null =>
    (receipt.status === "review" || receipt.status === "confirmed" ? filled[receipt.id] ?? filledIn(lines, receipt.total) : null);
  const here = loaded.filter((l) => shown.some((r) => r.id === l.receipt.id));
  /** one is being added: its tab stays while its photo isn't sent, whichever one is shown */
  const adding = !current || !!drafts[NEW]?.length || sending?.at === NEW;
  // with several on a small phone the tabs scroll: keep the open one in view
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => { tabs.current?.querySelector("[data-state=on]")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [at]);
  /** "Receipt 2", or just "Receipt" when it's the only one */
  const nameOf = (id: string, all = shown) => (all.length > 1 ? `Receipt ${all.findIndex((r) => r.id === id) + 1}` : "Receipt");

  // Wake the OCR server as soon as this screen opens, and keep it awake while it waits for the
  // photo: people often finish shopping, drive home, and only then scan the receipt. (While a
  // receipt is being read, the OCR server keeps itself awake.)
  const awaitingPhoto = current?.status !== "confirmed" && current?.status !== "processing";
  useEffect(() => (awaitingPhoto ? keepOcrAwake() : undefined), [awaitingPhoto]);

  // results arrive in the background: listen for this trip's receipts changing
  const listId = list?.id;
  useEffect(() => {
    if (!listId) return;
    const apply = (next: Receipt) => {
      const all = live.current.receipts;
      const cur = all.find((r) => r.id === next.id);
      if (cur ? cur.status === next.status : !isScanned(next)) return;
      put(next);
      setView((v) => v ?? next.id);
      setError(next.id);
      if (cur?.status === "processing") {
        const name = nameOf(next.id, all.filter(isScanned));
        if (next.status === "review") toast.success(name === "Receipt" ? "Receipt read — ready to review" : `${name} is ready to check`);
        if (next.status === "failed") toast.error(name === "Receipt" ? "Couldn't read the receipt" : `Couldn't read ${name}`);
      }
      if (!cur || next.status === "review" || next.status === "failed" || next.status === "confirmed") router.refresh();
    };
    const channel = supabase
      .channel(`receipts:${listId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "receipts", filter: `list_id=eq.${listId}` },
        (payload: RealtimePostgresChangesPayload<Receipt>) => { if (payload.eventType !== "DELETE") apply(payload.new); })
      .subscribe();

    // An iPhone freezes the app in the background, and a change sent meanwhile never arrives: ask
    // again when the app is back on screen (and now and then, in case the connection dropped).
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const { data } = await supabase.from("receipts").select("*").eq("list_id", listId).order("created_at");
      if (!data) return;
      const there = data as Receipt[];
      there.forEach(apply);
      // removed on another phone, or the whole list was (the page then sends you to Lists)
      if (live.current.receipts.some((r) => isScanned(r) && !there.some((t) => t.id === r.id))) router.refresh();
    };
    const t = setInterval(() => { if (live.current.receipts.some((r) => r.status === "processing")) check(); }, 20_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the helpers only use refs and setters
  }, [listId, supabase, router]);

  // tick the "waiting for N min" counter while a receipt is being read
  const processing = receipts.some((r) => r.status === "processing");
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [processing]);

  /** Wake the reader, then hand over these receipts (their photos are uploaded already). */
  async function scan(ids: string[]) {
    ids.forEach((id) => setError(id));
    setSending({ at: ids[0], ids, phase: "waking", waited: 0 });
    let problem: string | null = null;
    let sent = 0;
    if (await wakeOcr((waited) => setSending((s) => s && { ...s, waited }))) {
      setSending((s) => s && { ...s, phase: "sending" });
      for (const id of ids) {
        problem = await handOver(id);
        if (problem) break; // the rest would most likely fail too
        sent++;
        const queuedAt = new Date().toISOString();
        setNow(Date.now());
        change((cur) => cur.map((r) => (r.id === id ? { ...r, status: "processing", error: null, ocr_queued_at: queuedAt } : r)));
      }
    } else {
      problem = "The receipt reader didn't wake up. Check the OCR service on Render is running, then try again.";
    }
    setSending(null);
    if (problem) for (const id of ids.slice(sent)) setError(id, problem);
    if (createdTrip.current && sent) router.replace(`/lists/${createdTrip.current}/receipt`);
    else if (sent) router.refresh();
  }

  // photo uploaded earlier but never handed over (app closed while waking up): pick it up again
  const resumed = useRef(false);
  useEffect(() => {
    const left = loaded.map((l) => l.receipt).filter((r) => r.status === "uploaded" && r.storage_path);
    if (resumed.current || !left.length) return;
    resumed.current = true;
    scan(left.map((r) => r.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for what was there on opening
  }, []);

  /** @param n which of the receipts being added; past the last one starts another */
  function addPhoto(id: string, n: number, file: File) {
    setError(id);
    setView(id);
    const photo = { file, url: URL.createObjectURL(file) };
    setDrafts((cur) => {
      const slips = [...(cur[id] ?? [])];
      if ((slips[n]?.length ?? 0) < MAX_PARTS) slips[n] = [...(slips[n] ?? []), photo];
      return { ...cur, [id]: slips };
    });
  }

  function removePhoto(id: string, n: number, i: number) {
    URL.revokeObjectURL(drafts[id][n][i].url);
    setDrafts((cur) => ({
      ...cur, [id]: cur[id].map((s, j) => (j === n ? s.filter((_, k) => k !== i) : s)).filter((s) => s.length),
    }));
  }

  /** Upload one receipt's photo(s), top to bottom, and save where they are. */
  async function upload(trip: List, id: string, photos: Photo[], onPhase: (p: Phase) => void): Promise<Receipt> {
    onPhase("compressing");
    const blobs: Blob[] = [];
    for (const p of photos) blobs.push(await compressReceipt(p.file));
    onPhase("uploading");
    // Cloudflare R2: the phone uploads straight to it with links from the server. Without R2
    // set up, Supabase Storage as before. Part 1 keeps the plain name; parts 2.. get -2, -3, …
    const targets = await prepareReceiptUpload(id, blobs.length);
    if (targets && "error" in targets) throw new Error(targets.error);
    let paths: string[];
    if (targets) {
      for (let i = 0; i < blobs.length; i++) {
        const res = await fetch(targets[i].url, { method: "PUT", body: blobs[i], headers: { "content-type": "image/jpeg" } });
        if (!res.ok) throw new Error(`Couldn't upload the photo (${res.status})`);
      }
      paths = targets.map((t) => t.path);
    } else {
      paths = blobs.map((_, i) => `${trip.household_id}/${id}${i === 0 ? "" : `-${i + 1}`}.jpg`);
      for (let i = 0; i < blobs.length; i++) {
        const { error: upErr } = await supabase.storage
          .from("receipts")
          .upload(paths[i], blobs[i], { contentType: "image/jpeg", upsert: true });
        if (upErr) throw upErr;
      }
    }
    // save where they are; older photos no longer used (fewer parts, or the old store) are deleted
    const attached = await attachReceiptPhotos(id, paths);
    if ("error" in attached) throw new Error(attached.error);
    return attached.receipt;
  }

  /** Send the picked photos: new receipts, or clearer photos of one there is already. */
  async function sendPicked(id: string) {
    const slips = drafts[id] ?? [];
    if (!slips.length || sending) return;
    const stored: string[] = [];
    let made: string | null = null; // a new receipt whose photo isn't stored yet
    setError(id);
    try {
      let trip = list;
      for (const [n, photos] of slips.entries()) {
        const onPhase = (phase: Phase) => setSending({
          at: id, ids: [], phase, waited: 0, preview: photos[0].url,
          count: slips.length > 1 ? `Receipt ${n + 1} of ${slips.length}` : undefined,
        });
        onPhase("compressing");
        if (!trip) {
          const res = await startTripFromReceipt();
          if ("error" in res) throw new Error(res.error);
          trip = res.list;
          setList(trip);
          createdTrip.current = trip.id;
        }
        let rid = id;
        if (id === NEW) {
          const { data, error } = await supabase.from("receipts")
            .insert({ household_id: trip.household_id, list_id: trip.id }).select("id").single();
          if (error) throw error;
          rid = made = data.id as string;
        }
        put(await upload(trip, rid, photos, onPhase));
        made = null;
        stored.push(rid);
        setDrafts((cur) => ({ ...cur, [id]: cur[id].slice(1) }));
      }
    } catch (e) {
      if (made) await supabase.from("receipts").delete().eq("id", made);
      // this screen made the trip and no photo ever got stored: don't leave an empty trip behind
      if (createdTrip.current && !stored.length && !live.current.receipts.some(isScanned)) {
        await discardEmptyTrip(createdTrip.current).catch(() => {});
        createdTrip.current = null;
        setList(null);
      }
      setSending(null);
      const why = String((e as { message?: string })?.message ?? e);
      setError(id, /failed to fetch|load failed|network/i.test(why)
        ? "Couldn't send the photo. Check your connection, then try again." : why);
      // the ones before it are safe, and go along with the next try
      stored.forEach((s) => setError(s, "The photo is saved, but it hasn't been read yet."));
      return;
    } finally {
      slips.slice(0, stored.length).flat().forEach((p) => URL.revokeObjectURL(p.url));
    }
    resumed.current = true;
    // together with any left from a try that was cut off
    const left = live.current.receipts.filter((r) => r.status === "uploaded" && r.storage_path && !stored.includes(r.id));
    setView((v) => (v === id ? stored[0] : v));
    await scan([...left.map((r) => r.id), ...stored]);
  }

  /** A receipt was confirmed: on to the next one, or (all done) what wasn't bought, or the trip. */
  async function onSaved(saved: Receipt) {
    const all = live.current.receipts.filter(isScanned);
    change((cur) => cur.map((r) => (r.id === saved.id ? { ...r, status: "confirmed" } : r)));
    const next = live.current.drafts[NEW]?.length ? NEW : nextReceipt(all.filter((r) => r.id !== saved.id && isWaiting(r)))?.id;
    if (next) {
      toast.success(`${nameOf(saved.id, all)} saved`);
      setView(next);
      window.scrollTo({ top: 0 });
      router.refresh();
      return;
    }
    // anything still unticked wasn't bought: offer to start the next list with it
    const { data: left } = saved.list_id
      ? await supabase.from("list_items").select("id, name, quantity, unit")
        .eq("list_id", saved.list_id).eq("checked", false).order("position")
      : { data: null };
    if (left?.length) {
      setUnbought(left as Unbought[]);
      return; // the receipt is saved; the dialog decides where to go next
    }
    router.push(`/lists/${saved.list_id}`);
    router.refresh();
  }

  async function remove(r: Receipt) {
    const name = nameOf(r.id);
    const res = await removeReceipt(r.id).catch(() => ({ error: "Check your connection and try again." }));
    if (res.error) { toast.error(`Couldn't remove ${name}. ${res.error}`); return; }
    change((cur) => cur.filter((o) => o.id !== r.id));
    setView(nextReceipt(live.current.receipts)?.id ?? null);
    toast.success(`${name} removed`);
    router.refresh();
  }

  /** Everything about one receipt, or the ones being added. Hidden ones stay, with what was typed. */
  function panel(id: string, r: Receipt | null) {
    const mine = loaded.find((l) => l.receipt.id === id);
    const slips = drafts[id] ?? [];
    const busy = sending && (sending.at === id || sending.ids.includes(id)) ? sending : null;
    const reading = r?.status === "processing";
    const picking = !busy && slips.length > 0;
    const read = r?.status === "review" || r?.status === "confirmed";
    const arrived = mine?.receipt.status === "review" || mine?.receipt.status === "confirmed";
    const review = read && arrived && mine.lines.length > 0 ? mine : null;
    const error = errors[id] ?? (r?.status === "failed" ? r.error : null);
    const waitedMin = minutesSince(r?.ocr_queued_at ?? null, now);
    const stuck = reading && r.ocr_queued_at != null && now - new Date(r.ocr_queued_at).getTime() > STUCK_AFTER_MS;
    const twin = review && loaded.slice(0, loaded.indexOf(review)).find((o) =>
      sameReceipt({ total: o.receipt.total, lines: o.lines }, { total: review.receipt.total, lines: review.lines }));
    const removal = r && several && (
      <ConfirmDialog title={`Remove ${nameOf(id)}?`} action="Remove"
        description={r.status === "confirmed"
          ? "Its prices and spending are removed for everyone in the household. The items stay on the list."
          : "It isn't saved yet, so your prices and spending stay as they are."}
        onConfirm={() => remove(r)}
        trigger={<Button variant="ghost" className="text-destructive hover:text-destructive w-full"><Trash2 /> Remove {nameOf(id)}</Button>} />
    );

    return (
      <section key={id} hidden={id !== at} aria-label={r ? nameOf(id) : "New receipt"} className="space-y-4">
        {busy && (
          <Card>
            <CardContent className="flex flex-col items-center gap-4 py-6 text-center">
              {busy.preview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={busy.preview} alt="" className="max-h-48 rounded-lg object-contain opacity-60" />
              )}
              <Loader2 className="text-muted-foreground size-8 animate-spin" />
              <p className="text-sm">
                {busy.count && <span className="block font-medium">{busy.count}</span>}
                {PHASE_TEXT[busy.phase]}{busy.phase === "waking" && busy.waited > 0 ? ` ${busy.waited}s` : ""}
              </p>
              {busy.phase === "waking" && (
                <p className="text-muted-foreground text-xs">Keep this page open until reading starts — then you can leave.</p>
              )}
            </CardContent>
          </Card>
        )}

        {!busy && !picking && reading && (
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
              {stuck && (
                <Button variant="outline" disabled={!!sending} onClick={() => scan([id])}><RefreshCw /> Send again</Button>
              )}
              {!stuck && id === at && <NotifyMe />}
            </CardContent>
          </Card>
        )}

        {!busy && !reading && error && (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertDescription>
              <p>{error}</p>
              {r?.storage_path && !picking && (
                <Button size="sm" variant="outline" className="mt-3 text-foreground" disabled={!!sending} onClick={() => scan([id])}>
                  <RefreshCw /> Try again
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}

        {picking && (
          <PhotoPicker slips={slips} first={shown.length + 1} replacing={!!r} waiting={!!sending}
            onAdd={(n, f) => addPhoto(id, n, f)} onRemove={(n, i) => removePhoto(id, n, i)} onSend={() => sendPicked(id)} />
        )}

        {!busy && !picking && !reading && !read && (
          <Uploader onFile={(f) => addPhoto(id, 0, f)} kind={r ? "again" : shown.length ? "another" : "first"} />
        )}
        {/* read a moment ago: its lines are on their way */}
        {!busy && !picking && read && !review && (arrived
          ? <Uploader onFile={(f) => addPhoto(id, 0, f)} kind="again" />
          : <Loader2 aria-label="Loading" className="text-muted-foreground mx-auto my-10 size-6 animate-spin" />)}

        {review && (
          <div hidden={!!busy || picking} className="space-y-4">
            {twin && (
              <Alert className="border-amber-500/40 bg-amber-500/5 text-amber-900 dark:text-amber-200">
                <AlertTriangle />
                <AlertDescription className="text-inherit">
                  This looks like the same receipt as {nameOf(twin.receipt.id)}, so it would be counted twice. If it is, remove it below.
                </AlertDescription>
              </Alert>
            )}
            <ReviewEditor
              // new lines, or saved (here or on another phone): start again from what the server has
              key={`${review.receipt.status}-${review.receipt.confirmed_at}-${review.lines[0].id}`}
              receipt={review.receipt}
              initialLines={review.lines}
              items={items}
              elsewhere={several ? new Set(here.filter((l) => l !== review).flatMap((l) => contents(l)?.items.split(" ") ?? [])) : null}
              onFilled={(f) => setFilled((cur) =>
                (cur[id]?.items === f.items && cur[id].amount === f.amount ? cur : { ...cur, [id]: f }))}
              imageUrls={review.imageUrls}
              keepImages={keepImages}
              weighedNames={weighedNames}
              known={known}
              plannedStore={list?.store_name ?? null}
              locked={!!sending}
              onRescan={() => scan([id])}
              onReplace={(f) => addPhoto(id, 0, f)}
              onSaved={() => onSaved(review.receipt)}
            />
          </div>
        )}
        {!busy && !picking && removal}
      </section>
    );
  }

  const amounts = here.map((l) => contents(l)?.amount ?? null);
  const together = amounts.reduce<number>((s, a) => s + (a ?? 0), 0);

  return (
    <main className="px-4 pt-4">
      <header className="mb-4 flex items-start gap-1">
        <Link href={list ? `/lists/${list.id}` : "/"} aria-label="Back" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-ml-2 shrink-0")}>
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1 pt-1">
          <h1 className="truncate text-xl font-semibold tracking-tight">{several ? "Receipts" : "Receipt"}</h1>
          <p className="text-muted-foreground truncate text-sm">{list ? list.title : "Bought without a list"}</p>
        </div>
        {!adding && (
          <Button variant="outline" size="sm" className="mt-1 shrink-0" onClick={() => { setView(NEW); pingOcr(); }}>
            <Plus /> Add receipt
          </Button>
        )}
      </header>

      {shown.length + (adding ? 1 : 0) > 1 && (
        <div className="mb-4 space-y-2">
          <ToggleGroup ref={tabs} type="single" variant="outline" value={at} aria-label="Receipts of this trip"
            className="w-full overflow-x-auto" onValueChange={(v) => { if (v) setView(v); }}>
            {shown.map((r, i) => (
              <ReceiptTab key={r.id} id={r.id} name={`Receipt ${i + 1}`} done={r.status === "confirmed"}
                note={sending?.ids.includes(r.id) || sending?.at === r.id ? "Sending…"
                  : r.status === "confirmed" ? money(amounts[here.findIndex((l) => l.receipt.id === r.id)])
                  : TAB_NOTE[r.status]} />
            ))}
            {adding && <ReceiptTab id={NEW} name={`Receipt ${shown.length + 1}`} note={sending?.at === NEW ? "Sending…" : "New"} />}
          </ToggleGroup>
          {several && amounts.some((a) => a !== null) && (
            <p className="flex justify-between px-1 text-sm">
              <span className="text-muted-foreground">{shown.length === 2 ? "Both receipts" : `All ${shown.length} receipts`}</span>
              <span className="font-medium tabular-nums">{money(together)}{amounts.some((a) => a === null) && <span className="text-muted-foreground font-normal"> so far</span>}</span>
            </p>
          )}
        </div>
      )}

      {shown.map((r) => panel(r.id, r))}
      {panel(NEW, null)}

      {unbought && list && (
        <UnboughtDialog householdId={list.household_id} listId={list.id} items={unbought}
          onAnotherReceipt={() => { setUnbought(null); setView(NEW); router.refresh(); }}
          onClose={() => { router.push(`/lists/${list.id}`); router.refresh(); }}
          onMoved={(id) => router.push(`/lists/${id}`)} />
      )}
    </main>
  );
}

const TAB_NOTE: Record<Exclude<Receipt["status"], "confirmed">, string> = {
  uploaded: "Not read yet", processing: "Reading…", review: "Ready to check", failed: "Couldn't read",
};

function ReceiptTab({ id, name, note, done }: { id: string; name: string; note: string; done?: boolean }) {
  return (
    <ToggleGroupItem value={id} className="h-auto min-w-max flex-1 flex-col items-start gap-0 px-3 py-2">
      <span className="flex items-center gap-1 whitespace-nowrap">{name}{done && <Check aria-label="Saved" className="size-3.5" />}</span>
      <span className="text-muted-foreground text-xs font-normal whitespace-nowrap tabular-nums">{note}</span>
    </ToggleGroupItem>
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
        const next: PushPrefs = {
          receipts: true, lists: prefs?.lists ?? false, reminders: prefs?.reminders ?? false,
          budget: prefs?.budget ?? false, updates: prefs?.updates ?? false,
        };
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
 * The photos picked, before reading: one card per receipt. A receipt too long for one clear photo
 * is taken in parts, top to bottom, each overlapping the last by a few lines; they're read as one.
 * A trip paid in two goes has two receipts, each read on its own.
 */
function PhotoPicker({ slips, first, replacing, waiting, onAdd, onRemove, onSend }: {
  /** the photos of each receipt */
  slips: Photo[][];
  /** the number of the first one */
  first: number;
  /** clearer photos for a receipt there is already: only that one */
  replacing: boolean;
  /** another receipt is being sent */
  waiting: boolean;
  onAdd: (slip: number, f: File) => void;
  onRemove: (slip: number, i: number) => void;
  onSend: () => void;
}) {
  const several = slips.length > 1;
  return (
    <>
      {slips.map((photos, n) => {
        const name = several || first > 1 ? `Receipt ${first + n}` : "Your receipt photo";
        return (
          <Card key={photos[0].url}>
            <CardContent className="space-y-4">
              <p className="font-medium">
                {replacing ? "New photo" : name}
                {photos.length > 1 && <span className="text-muted-foreground font-normal"> · {photos.length} photos</span>}
              </p>
              <ol className="grid grid-cols-2 gap-2">
                {photos.map((p, i) => (
                  <li key={p.url} className="bg-muted relative aspect-[3/4] overflow-hidden rounded-lg border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt={`${several ? `${name}, part` : "Part"} ${i + 1}`} className="size-full object-cover object-top" />
                    {photos.length > 1 && (
                      <span className="bg-background/90 absolute bottom-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium">
                        Part {i + 1}
                      </span>
                    )}
                    <button type="button" aria-label={`Remove ${several ? `${name}, ` : ""}part ${i + 1}`} onClick={() => onRemove(n, i)}
                      className="bg-background/90 absolute top-1.5 right-1.5 flex size-8 items-center justify-center rounded-full border">
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ol>
              {photos.length < MAX_PARTS && (
                <div className="space-y-1.5">
                  <FileButton onFile={(f) => onAdd(n, f)} variant="outline" size="default"><Plus /> Add next part</FileButton>
                  <p className="text-muted-foreground text-center text-xs">
                    Same receipt, too long for one photo? Overlap the last photo by a few lines.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
      {!replacing && (
        <div className="space-y-1.5">
          <FileButton onFile={(f) => onAdd(slips.length, f)} variant="outline"><ReceiptIcon /> Add another receipt</FileButton>
          <p className="text-muted-foreground text-center text-xs">Paid in two goes? Add the other receipt of this trip too.</p>
        </div>
      )}
      <Button size="lg" className="w-full" disabled={waiting} onClick={onSend}>
        {waiting ? <><Loader2 className="animate-spin" /> Sending the other receipt first…</>
          : <><ScanLine /> {several ? `Read ${slips.length} receipts` : "Read receipt"}</>}
      </Button>
    </>
  );
}

const UPLOADER_TEXT = {
  first: ["Scan your receipt", "Lay it flat in good light and fit the whole receipt in the photo. Items and prices are detected automatically. More than one receipt? Add the others after this photo."],
  another: ["Add another receipt", "For the same trip, such as when you paid in two goes. It's checked on its own, and the trip adds them all up."],
  again: ["Upload a clearer photo", "Lay it flat in good light and fit the whole receipt in the photo. Items and prices are detected automatically."],
} as const;

function Uploader({ onFile, kind }: { onFile: (f: File) => void; kind: keyof typeof UPLOADER_TEXT }) {
  const [title, text] = UPLOADER_TEXT[kind];
  return (
    <Card>
      <CardContent className="text-center">
        <div className="bg-muted mx-auto mb-3 flex size-12 items-center justify-center rounded-full">
          <Camera className="size-5" />
        </div>
        <p className="mb-1 font-medium">{title}</p>
        <p className="text-muted-foreground mb-5 text-sm">{text}</p>
        <div className="grid gap-2">
          <FileButton onFile={onFile} capture><Camera /> Take photo</FileButton>
          <FileButton onFile={onFile} variant="outline"><ImageIcon /> Choose from library</FileButton>
        </div>
      </CardContent>
    </Card>
  );
}

const NEW_ITEM = "__new__";

function ReviewEditor({ receipt, initialLines, items, elsewhere, onFilled, imageUrls, keepImages, weighedNames, known, plannedStore, locked, onRescan, onReplace, onSaved }: {
  receipt: Receipt; initialLines: ReceiptLine[]; items: ListItem[]; imageUrls: string[];
  /** ids of the items on the trip's other receipts; null when this is the only one */
  elsewhere: Set<string> | null;
  /** what's filled in, whenever it changes */
  onFilled: (f: Filled) => void;
  keepImages: boolean; weighedNames: string[]; known: Known[]; plannedStore: string | null;
  /** another receipt is being sent, so this one can't be sent again yet */
  locked: boolean;
  onRescan: () => void; onReplace: (f: File) => void;
  /** confirmed: the prices are saved */
  onSaved: () => Promise<void>;
}) {
  const supabase = createClient();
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
  const now = filledIn(lines, totalNum);
  useEffect(() => onFilled({ items: now.items, amount: now.amount }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when they change
    [now.items, now.amount]);
  const matchedIds = new Set(now.items.split(" "));
  const notOnReceipt = items.filter((i) => !matchedIds.has(i.id) && !elsewhere?.has(i.id));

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
      await onSaved();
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
            <Label htmlFor={`store-${receipt.id}`}>Store</Label>
            <Input id={`store-${receipt.id}`} value={store} disabled={!editing} onChange={(e) => setStore(e.target.value)} />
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
            <FieldLabel htmlFor={`date-${receipt.id}`}>Date</FieldLabel>
            <DatePicker id={`date-${receipt.id}`} value={date} disabled={!editing} onChange={setDate} />
          </Field>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor={`total-${receipt.id}`}>Total (RM)</FieldLabel>
            <Input id={`total-${receipt.id}`} inputMode="decimal" className="tabular-nums" value={total} disabled={!editing}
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
          {elsewhere ? "Not on any receipt so far" : "Not found on receipt"}: {notOnReceipt.map((i) => i.name).join(", ")}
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
              // solid behind the buttons: in dark mode they're see-through, over the lines
              <div className="bg-background grid grid-cols-2 gap-2 rounded-lg">
                <Button variant="outline" onClick={onRescan} disabled={locked || !receipt.storage_path}>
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
