"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { money, qty as fmtQty } from "@/lib/format";
import type { Category, List, ListItem, Receipt } from "@/lib/types";
import { UNCATEGORISED, guessCategoryFor } from "@/lib/categories";
import { deleteList, duplicateList } from "../../../actions";
import { Check, ChevronLeft, CloudOff, Copy, Minus, MoreHorizontal, Pencil, Plus, RotateCcw, Store, Tag, Trash2, X } from "lucide-react";
import {
  Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { cn } from "@/lib/utils";
import { LIST_SIZE_STYLES, type ListSize } from "@/lib/list-size";
import { keepOcrAwake, pingOcr } from "@/lib/ocr-wake";
import { type Known, itemKey } from "@/lib/item-names";
import { AddItemField } from "./add-item-field";
import { StorePicker } from "@/components/store-picker";
import { useListActivity } from "./use-list-activity";
import {
  type PendingTicks, type Tick, isNetworkFailure, loadPending, sameTick, savePending, withPending,
} from "@/lib/offline-ticks";
import {
  DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";

interface Props {
  initialList: List;
  initialItems: ListItem[];
  receipt: Receipt | null;
  /** frequently bought names (quick-add chips are switched off for now) */
  /** names the household already uses, most used first (suggested while typing) */
  known: Known[];
  /** stores used before, for "Change store" */
  stores: string[];
  /** shopping row size, from Settings (per device) */
  listSize: ListSize;
  /** lower-cased item name -> category id this household used last time */
  knownCategories: Record<string, string>;
  /** household categories, in aisle order (set in Settings) */
  categories: Category[];
  userId: string;
  memberNames: Record<string, string>;
}

/** crypto.randomUUID only exists on https/localhost; phones on the LAN dev server use http */
function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** "2 milk", "milk x2", "1.5 kg chicken" -> { name, quantity, unit } */
function parseEntry(raw: string): { name: string; quantity: number; unit: string | null } {
  let s = raw.trim();
  let quantity = 1;
  let unit: string | null = null;
  let m = s.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|pcs|pack|pkt|btl|tin)?\s+(.+)$/i);
  if (m) {
    quantity = Number(m[1].replace(",", "."));
    unit = m[2]?.toLowerCase() ?? null;
    s = m[3];
  } else if ((m = s.match(/^(.+?)\s*[x×]\s*(\d+(?:[.,]\d+)?)$/i))) {
    s = m[1];
    quantity = Number(m[2].replace(",", "."));
  }
  return { name: s.charAt(0).toUpperCase() + s.slice(1), quantity: quantity > 0 ? quantity : 1, unit };
}

/** "2 tomatoes", "1.5 kg ayam", "eggs x2": an amount was typed (not just the name) */
function hasAmount(raw: string): boolean {
  return /^\s*\d/.test(raw) || /[x×]\s*\d+(?:[.,]\d+)?\s*$/i.test(raw);
}

interface Section { key: string; title: string; items: ListItem[] }

export function ListView({ initialList, initialItems, receipt, known, stores, knownCategories, categories, userId, memberNames, listSize }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const [list, setList] = useState(initialList);
  const [items, setItems] = useState(initialItems);
  // tells the rest of the household what changed (batched; ticks aren't reported)
  const report = useListActivity(initialList.id, initialList.created_at, initialItems.length);
  const [entry, setEntry] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [choosingStore, setChoosingStore] = useState(false);
  const [storeDraft, setStoreDraft] = useState("");
  const [, startTransition] = useTransition();
  // stays pending until the new list has opened; then the "Duplicating…" toast goes
  const [duplicating, startDuplicate] = useTransition();
  useEffect(() => { if (!duplicating) toast.dismiss("duplicate"); }, [duplicating]);
  const inputRef = useRef<HTMLInputElement>(null);
  // categories picked in this session, so re-adding "milk" lands where you put it
  const learned = useRef<Record<string, string | null>>({});
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const mode = list.status;

  // ---- ticks made without signal: kept on this phone until they reach the server ----
  const [pending, setPendingState] = useState<PendingTicks>({});
  const pendingRef = useRef<PendingTicks>({});
  const [online, setOnline] = useState(true);
  const flushing = useRef(false);
  const pendingCount = Object.keys(pending).length;

  function setPending(next: PendingTicks) {
    pendingRef.current = next;
    setPendingState(next);
    savePending(list.id, next);
  }
  /** forget a pending tick once saved — unless it was changed again meanwhile */
  function settle(id: string, tick: Tick) {
    if (!sameTick(pendingRef.current[id], tick)) return;
    const rest = { ...pendingRef.current };
    delete rest[id];
    setPending(rest);
  }

  /** latest rows from the server (realtime misses changes made while we were offline) */
  async function refetch() {
    const [{ data: rows }, { data: fresh }] = await Promise.all([
      supabase.from("list_items").select("*").eq("list_id", list.id),
      supabase.from("lists").select("*").eq("id", list.id).maybeSingle(),
    ]);
    if (rows) setItems(withPending(rows as ListItem[], pendingRef.current));
    if (fresh) setList(fresh as List);
  }

  /** send ticks saved on this phone; returns true when none are left */
  async function flush(): Promise<boolean> {
    const entries = Object.entries(pendingRef.current);
    if (!entries.length) return true;
    if (flushing.current) return false;
    flushing.current = true;
    let sent = 0;
    let stillOffline = false;
    try {
      for (const [id, tick] of entries) {
        const res = await supabase.from("list_items").update(tick).eq("id", id);
        if (isNetworkFailure(res)) { stillOffline = true; break; }
        settle(id, tick); // saved, or refused (e.g. item deleted meanwhile): either way, stop retrying
        if (!res.error) sent++;
      }
    } finally {
      flushing.current = false;
    }
    setOnline(!stillOffline);
    if (sent && !stillOffline) {
      toast.success(`${sent} tick${sent === 1 ? "" : "s"} synced`);
      refetch();
    }
    return !stillOffline && Object.keys(pendingRef.current).length === 0;
  }

  useEffect(() => {
    // ticks left over from last time (app closed or reloaded while offline). Read after
    // hydration: localStorage doesn't exist on the server.
    queueMicrotask(() => {
      setOnline(navigator.onLine); // e.g. reopened from the offline copy
      const saved = loadPending(list.id);
      if (!Object.keys(saved).length) return;
      pendingRef.current = saved;
      setPendingState(saved);
      setItems((cur) => withPending(cur, saved));
      flush();
    });
    const goOnline = () => { setOnline(true); flush().then(() => refetch()); };
    const goOffline = () => setOnline(false);
    // back from the background (an iPhone freezes the app there, so live changes were missed):
    // catch up on items, and on the receipt (it may have been read meanwhile)
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      flush().then(() => refetch()).then(() => router.refresh());
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per list
  }, [list.id]);

  // iPhones don't always fire "online" when signal returns, so keep retrying while ticks wait
  useEffect(() => {
    if (!pendingCount) return;
    const t = setInterval(() => { flush(); }, 15_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCount > 0]);

  // ---- live sync with other household members ----
  useEffect(() => {
    const channel = supabase
      .channel(`list:${list.id}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "list_items", filter: `list_id=eq.${list.id}` },
        (payload: RealtimePostgresChangesPayload<ListItem>) => {
          setItems((cur) => {
            if (payload.eventType === "DELETE") return cur.filter((i) => i.id !== (payload.old as ListItem).id);
            // a change from someone else must not undo a tick this phone hasn't sent yet
            const [row] = withPending([payload.new as ListItem], pendingRef.current);
            const exists = cur.some((i) => i.id === row.id);
            return exists ? cur.map((i) => (i.id === row.id ? row : i)) : [...cur, row];
          });
        })
      .on("postgres_changes",
        { event: "UPDATE", schema: "public", table: "lists", filter: `id=eq.${list.id}` },
        (payload: RealtimePostgresChangesPayload<List>) => setList(payload.new as List))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [list.id, supabase]);

  // The free OCR server takes minutes to wake from sleep (and sleeps after 15 idle min). While
  // shopping, keep it warm so it's ready to read the receipt the moment you reach checkout.
  useEffect(() => (mode === "shopping" ? keepOcrAwake() : undefined), [mode]);

  // grouped by aisle in store-walk order; while shopping, ticked items drop into "In trolley"
  const sections = useMemo<Section[]>(() => {
    const byPos = [...items].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
    const open = mode === "shopping" ? byPos.filter((i) => !i.checked) : byPos;
    const groups = new Map<string, ListItem[]>();
    for (const i of open) {
      const id = i.category_id && catById.has(i.category_id) ? i.category_id : "";
      groups.set(id, [...(groups.get(id) ?? []), i]);
    }
    // categories in their Settings order, then anything uncategorised
    const out: Section[] = [...categories.map((c) => c.id), ""]
      .filter((id) => groups.has(id))
      .map((id) => {
        const c = catById.get(id) ?? UNCATEGORISED;
        return { key: id || "none", title: c.name, items: groups.get(id)! };
      });
    const ticked = mode === "shopping" ? byPos.filter((i) => i.checked) : [];
    if (ticked.length) out.push({ key: "trolley", title: "In trolley", items: ticked });
    return out;
  }, [items, mode, categories, catById]);

  const onListKeys = useMemo(() => new Set(items.map((i) => itemKey(i.name))), [items]);
  const checkedCount = items.filter((i) => i.checked).length;
  const spent = items.reduce((s, i) => s + Number(i.line_total ?? 0), 0);
  // a trip that's already been paid for: back in planning only to fix its items, so it's
  // completed again rather than shopped again
  const pastTrip = spent > 0 || receipt?.status === "confirmed";
  // a receipt that's been sent but not confirmed yet (a photo is involved, so shopping happened)
  const receiptWaiting = !!receipt && receipt.status !== "confirmed" && (receipt.status !== "uploaded" || !!receipt.storage_path);

  function fail(msg: string, rollback: () => void) {
    rollback();
    toast.error(msg);
  }

  async function addItem(raw: string) {
    if (!raw.trim()) return;
    const parsed = parseEntry(raw);
    // already on the list ("Tomato" vs "Tomatoes" count as the same): never a second row
    const existing = items.find((i) => itemKey(i.name) === itemKey(parsed.name));
    if (existing) return addToExisting(existing, parsed, hasAmount(raw));
    const key = itemKey(parsed.name); // "Apple" gets the category "Apples" had
    const category_id = key in learned.current ? learned.current[key]
      : knownCategories[key] && catById.has(knownCategories[key]) ? knownCategories[key]
      : guessCategoryFor(parsed.name, categories)?.id ?? null;
    const temp: ListItem = {
      id: uuid(), list_id: list.id, household_id: list.household_id,
      name: parsed.name, quantity: parsed.quantity, unit: parsed.unit, note: null, category_id,
      checked: false, checked_by: null, checked_at: null, unit_price: null, line_total: null,
      position: Math.max(0, ...items.map((i) => i.position)) + 1, created_at: new Date().toISOString(),
    };
    setItems((cur) => [...cur, temp]);
    setEntry("");
    inputRef.current?.focus();
    const { id, list_id, household_id, name, quantity, unit, position } = temp;
    const { error } = await supabase.from("list_items")
      .insert({ id, list_id, household_id, name, quantity, unit, position, category_id });
    if (error) fail(`Couldn't add "${name}"`, () => setItems((cur) => cur.filter((i) => i.id !== temp.id)));
    else report("added", name);
  }

  /**
   * The item typed is already on the list. With an amount ("2 tomatoes") it's added to what's
   * there; without one it was most likely forgotten, so nothing changes unless "Add 1 more".
   */
  function addToExisting(existing: ListItem, parsed: ReturnType<typeof parseEntry>, amountTyped: boolean) {
    setEntry("");
    inputRef.current?.focus();
    const unit = existing.unit ?? null;
    const label = (q: number) => `${fmtQty(q)}${unit ? ` ${unit}` : ""}`;
    const bump = (by: number) => {
      const quantity = Math.round((Number(existing.quantity) + by) * 1000) / 1000;
      patchItem(existing, { quantity });
      toast.success(`${existing.name} is now ×${label(quantity)}`, { id: "dup-done" });
      toast.dismiss("dup");
    };
    if (amountTyped && (parsed.unit ?? null) === unit) return bump(parsed.quantity);
    toast(`${existing.name} is already on the list (×${label(Number(existing.quantity))})`, {
      id: "dup",
      description: amountTyped ? "In different units, so change its amount on the list." : undefined,
      action: amountTyped || unit ? undefined : { label: "Add 1 more", onClick: () => bump(1) },
    });
  }

  async function patchItem(item: ListItem, patch: Partial<ListItem>) {
    setItems((cur) => cur.map((i) => (i.id === item.id ? { ...i, ...patch } : i)));
    const { error } = await supabase.from("list_items").update(patch).eq("id", item.id);
    if (error) fail("Couldn't save — check your connection", () =>
      setItems((cur) => cur.map((i) => (i.id === item.id ? item : i))));
    else if ("name" in patch || "quantity" in patch) report("edited", patch.name ?? item.name);
  }

  function renameItem(item: ListItem, raw: string) {
    const name = raw.trim().slice(0, 120);
    if (!name || name === item.name) return;
    const other = items.find((i) => i.id !== item.id && itemKey(i.name) === itemKey(name));
    if (other) {
      toast(`${other.name} is already on the list`, { id: "dup", description: "Change its amount instead of adding it twice." });
      return;
    }
    patchItem(item, { name });
  }

  function setCategory(item: ListItem, category_id: string | null) {
    learned.current[itemKey(item.name)] = category_id;
    patchItem(item, { category_id });
  }

  async function toggle(item: ListItem) {
    if (navigator.vibrate) navigator.vibrate(10);
    const checked = !item.checked;
    const tick: Tick = {
      checked,
      checked_by: checked ? userId : null,
      checked_at: checked ? new Date().toISOString() : null,
    };
    setItems((cur) => cur.map((i) => (i.id === item.id ? { ...i, ...tick } : i)));
    // saved on the phone first, so it survives losing signal (or the app being closed)
    setPending({ ...pendingRef.current, [item.id]: tick });
    const res = await supabase.from("list_items").update(tick).eq("id", item.id);
    if (isNetworkFailure(res)) { setOnline(false); return; } // stays saved; sent when back online
    settle(item.id, tick);
    if (res.error) fail("Couldn't save — try again", () =>
      setItems((cur) => cur.map((i) => (i.id === item.id ? { ...i, checked: item.checked,
        checked_by: item.checked_by, checked_at: item.checked_at } : i))));
    else setOnline(true);
  }

  // ---- drag to reorder (planning only) ----
  // stable id so server and browser render the same accessibility ids (avoids a hydration warning)
  const dndId = useId();
  const sensors = useSensors(
    // mouse: start after a small move; touch: press-and-hold so normal swipes still scroll
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // every planning item in on-screen order, and which section (category) each sits in
  const planningOrder = useMemo(() => sections.flatMap((sec) => sec.items), [sections]);
  const sectionOf = useMemo(
    () => new Map(sections.flatMap((sec) => sec.items.map((i) => [i.id, sec.key] as const))),
    [sections],
  );

  async function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = planningOrder.findIndex((i) => i.id === active.id);
    const to = planningOrder.findIndex((i) => i.id === over.id);
    if (from < 0 || to < 0) return;

    // dropped among another section's items → it takes that category
    const target = sectionOf.get(String(over.id));
    const moved = planningOrder[from];
    const category_id = target === "none" ? null : (target ?? moved.category_id);
    if (category_id !== moved.category_id) learned.current[itemKey(moved.name)] = category_id;

    const next = arrayMove(planningOrder, from, to).map((i, n) => ({
      ...i, position: n + 1, ...(i.id === moved.id ? { category_id } : {}),
    }));
    const changed = next.filter((i) => {
      const old = items.find((x) => x.id === i.id);
      return old && (old.position !== i.position || old.category_id !== i.category_id);
    });
    if (!changed.length) return;

    const prev = items;
    setItems((cur) => cur.map((i) => next.find((n) => n.id === i.id) ?? i));
    const results = await Promise.all(changed.map((i) =>
      supabase.from("list_items")
        .update(i.id === moved.id ? { position: i.position, category_id } : { position: i.position })
        .eq("id", i.id)));
    if (results.some((r) => r.error)) fail("Couldn't reorder — check your connection", () => setItems(prev));
  }

  async function removeItem(item: ListItem) {
    setItems((cur) => cur.filter((i) => i.id !== item.id));
    const { error } = await supabase.from("list_items").delete().eq("id", item.id);
    if (error) return fail("Couldn't delete", () => setItems((cur) => [...cur, item]));
    report("removed", item.name);
    // a swipe is easy to do by accident, so offer a quick way back
    toast(`Removed "${item.name}"`, { action: { label: "Undo", onClick: () => restoreItem(item) } });
  }

  async function restoreItem(item: ListItem) {
    setItems((cur) => (cur.some((i) => i.id === item.id) ? cur : [...cur, item]));
    const { id, list_id, household_id, name, quantity, unit, note, category_id, position,
      checked, checked_by, checked_at, unit_price, line_total } = item;
    const { error } = await supabase.from("list_items").insert({ id, list_id, household_id, name, quantity, unit,
      note, category_id, position, checked, checked_by, checked_at, unit_price, line_total });
    if (error) fail(`Couldn't restore "${name}"`, () => setItems((cur) => cur.filter((i) => i.id !== id)));
    else report("added", name);
  }

  async function setStatus(status: List["status"]) {
    const prev = list;
    // a past trip keeps its date while being edited, so completing it again doesn't move it to today
    const completed_at = status === "done" ? list.completed_at ?? new Date().toISOString()
      : pastTrip ? list.completed_at : null;
    const patch = { status, completed_at };
    setList({ ...list, ...patch });
    const { error } = await supabase.from("lists").update(patch).eq("id", list.id);
    if (error) fail("Couldn't update list", () => setList(prev));
    else startTransition(() => router.refresh());
  }

  async function changeStore(raw: string) {
    const store_name = raw.trim().slice(0, 40) || null;
    setChoosingStore(false);
    if (store_name === (list.store_name ?? null)) return;
    const prev = list;
    setList({ ...list, store_name });
    const { error } = await supabase.from("lists").update({ store_name }).eq("id", list.id);
    if (error) fail("Couldn't change the store", () => setList(prev));
    else startTransition(() => router.refresh());
  }

  async function rename(raw: string) {
    const title = raw.trim().slice(0, 120);
    setRenaming(false);
    if (!title || title === list.title) return;
    const prev = list;
    setList({ ...list, title });
    const { error } = await supabase.from("lists").update({ title }).eq("id", list.id);
    if (error) fail("Couldn't rename list", () => setList(prev));
    else startTransition(() => router.refresh());
  }

  async function finishShopping() {
    if (checkedCount === 0) return;
    pingOcr(); // after a long shop it has likely gone back to sleep: start waking it now
    if (!(await flush())) {
      toast.error("No signal yet. Your ticks are saved on this phone — finish once you're back online.");
      return;
    }
    await setStatus("done");
    router.push(`/lists/${list.id}/receipt`);
  }

  return (
    <main className="px-4 pt-4">
      <header className="mb-4 flex items-start gap-1">
        <Link href="/" aria-label="Back" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-ml-2 shrink-0")}>
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1 pt-1">
          <h1 className="truncate text-xl font-semibold tracking-tight">{list.title}</h1>
          <p className="text-muted-foreground text-sm">
            {mode === "planning" && `${items.length} item${items.length === 1 ? "" : "s"} · ${pastTrip ? "Editing past trip" : "Planning"}`}
            {mode === "shopping" && `${checkedCount} of ${items.length} in trolley`}
            {mode !== "done" && list.store_name && ` · ${list.store_name}`}
            {mode === "done" && (spent > 0 ? `Spent ${money(spent)}${list.store_name ? ` at ${list.store_name}` : ""}` : "Shopping done")}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More" className="-mr-2"><MoreHorizontal className="size-5" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onSelect={() => setRenaming(true)}><Pencil /> Rename list</DropdownMenuItem>
            {mode !== "done" && (
              <DropdownMenuItem onSelect={() => { setStoreDraft(list.store_name ?? ""); setChoosingStore(true); }}>
                <Store /> {list.store_name ? "Change store" : "Choose store"}
              </DropdownMenuItem>
            )}
            {mode !== "planning" && (
              <DropdownMenuItem onSelect={() => setStatus("planning")}><RotateCcw /> Back to planning</DropdownMenuItem>
            )}
            {mode === "done" && (
              // a new plan with what was bought on this trip; this list stays as it is
              <DropdownMenuItem disabled={duplicating} onSelect={() => {
                toast.loading("Duplicating…", { id: "duplicate" });
                startDuplicate(async () => {
                  let res: Awaited<ReturnType<typeof duplicateList>>;
                  try {
                    res = await duplicateList(list.id);
                  } catch {
                    res = { error: "Check your connection and try again." };
                  }
                  if ("error" in res) { toast.dismiss("duplicate"); toast.error(`Couldn't duplicate this list. ${res.error}`); }
                  else router.push(`/lists/${res.id}`); // the toast goes once the new list has opened
                });
              }}><Copy /> Duplicate</DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}><Trash2 /> Delete list</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Dialog open={renaming} onOpenChange={setRenaming}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Rename list</DialogTitle>
            </DialogHeader>
            <form onSubmit={(e) => { e.preventDefault(); rename(String(new FormData(e.currentTarget).get("title") ?? "")); }}
              className="space-y-4">
              <Input name="title" defaultValue={list.title} maxLength={120} required autoFocus
                aria-label="List name" enterKeyHint="done" onFocus={(e) => e.currentTarget.select()} />
              <DialogFooter>
                <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
                <Button>Save</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        <Dialog open={choosingStore} onOpenChange={setChoosingStore}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Which store?</DialogTitle>
            </DialogHeader>
            <form onSubmit={(e) => { e.preventDefault(); changeStore(storeDraft); }} className="space-y-4">
              <StorePicker id="list-store" value={storeDraft} onChange={setStoreDraft} stores={stores} />
              <DialogFooter>
                <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
                <Button>Save</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete}
          title="Delete this list?" description="Its items, ticks, receipt and the prices from it are removed for everyone in the household."
          onConfirm={() => startTransition(() => deleteList(list.id))} />
      </header>

      {mode === "shopping" && items.length > 0 && (
        <Progress value={(checkedCount / items.length) * 100} className="mb-4" aria-label="Shopping progress" />
      )}

      {(pendingCount > 0 || !online) && (
        <div role="status" className="bg-muted text-muted-foreground mb-4 flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-sm">
          <CloudOff className="mt-0.5 size-4 shrink-0" />
          <p>
            {!online ? <span className="text-foreground font-medium">No signal. </span> : null}
            {pendingCount > 0
              ? online
                ? `Syncing ${pendingCount} tick${pendingCount === 1 ? "" : "s"}…`
                : `${pendingCount} tick${pendingCount === 1 ? " is" : "s are"} saved on this phone and will sync when you're back online.`
              : "You can keep ticking — it will sync when you're back online."}
          </p>
        </div>
      )}

      {mode !== "done" && (
        <AddItemField value={entry} onChange={setEntry} onAdd={addItem} inputRef={inputRef}
          placeholder={mode === "shopping" ? "Forgot something?" : "Add item, e.g. 2 milk"}
          known={known} onListKeys={onListKeys} />
      )}

      {items.length === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm">Nothing on this list yet.</p>
      ) : (
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}
          modifiers={[restrictToVerticalAxis]}>
        <SortableContext items={planningOrder.map((i) => i.id)} strategy={verticalListSortingStrategy}
          disabled={mode !== "planning"}>
        <div className="space-y-5">
          {sections.map((sec) => (
            <section key={sec.key} aria-label={sec.title}>
              <h2 className="text-muted-foreground mb-1.5 flex items-center justify-between px-1 text-xs font-medium uppercase tracking-wider">
                <span>{sec.title}</span>
                <span className="tabular-nums">{sec.items.length}</span>
              </h2>
              <ul className="rounded-xl border bg-card divide-y [&>li:first-child]:rounded-t-xl [&>li:last-child]:rounded-b-xl">
                {sec.items.map((item) => (
                  <ItemRow key={item.id} item={item} mode={mode} categories={categories} size={listSize}
                    who={item.checked_by && item.checked_by !== userId ? memberNames[item.checked_by] : undefined}
                    onToggle={() => toggle(item)}
                    onQty={(q) => patchItem(item, { quantity: q })}
                    onCategory={(c) => setCategory(item, c)}
                    onRemove={() => removeItem(item)}
                    onRename={(name) => renameItem(item, name)} />
                ))}
              </ul>
            </section>
          ))}
        </div>
        </SortableContext>
        </DndContext>
      )}

      {mode === "done" && spent > 0 && (
        <div className="mt-3 flex justify-between px-1 font-semibold">
          <span>Total</span><span className="tabular-nums">{money(spent)}</span>
        </div>
      )}

      <div className="sticky bottom-[calc(var(--nav-total)+0.5rem)] mt-6 pb-2">
        {/* a receipt waiting (being read, ready, or to try again) comes first in any mode: it's
            what's left to do. Without this a trip started from a receipt, or put back into planning,
            had no way to it from the list. */}
        {mode !== "done" && receiptWaiting && (
          <Link href={`/lists/${list.id}/receipt`} className={cn(buttonVariants({ size: "lg" }), "w-full shadow-lg")}>
            {receipt!.status === "review" ? "Receipt ready — review it"
              : receipt!.status === "processing" ? "Reading receipt… (tap to check)"
              : "Continue receipt"}
          </Link>
        )}
        {mode === "planning" && !receiptWaiting && pastTrip && (
          <Button size="lg" className="w-full shadow-lg" onClick={() => setStatus("done")}>
            <Check /> Mark as complete
          </Button>
        )}
        {mode === "planning" && !receiptWaiting && !pastTrip && items.length > 0 && (
          <Button size="lg" className="w-full shadow-lg" onClick={() => setStatus("shopping")}>Start shopping</Button>
        )}
        {mode === "shopping" && !receiptWaiting && (
          <Button size="lg" className="w-full shadow-lg" onClick={finishShopping} disabled={checkedCount === 0}>
            Finish & scan receipt
          </Button>
        )}
        {mode === "done" && (
          <Link href={`/lists/${list.id}/receipt`} className={cn(buttonVariants({ size: "lg" }), "w-full shadow-lg")}>
            {!receipt ? "Scan receipt"
              : receipt.status === "confirmed" ? "View receipt"
              : receipt.status === "processing" ? "Reading receipt… (tap to check)"
              : receipt.status === "review" ? "Receipt ready — review it"
              : "Continue receipt"}
          </Link>
        )}
      </div>
    </main>
  );
}

function ItemRow({ item, mode, categories, size, who, onToggle, onQty, onCategory, onRemove, onRename }: {
  item: ListItem; mode: List["status"]; categories: Category[]; size: ListSize; who?: string;
  onToggle: () => void; onQty: (q: number) => void; onCategory: (c: string | null) => void; onRemove: () => void;
  onRename: (name: string) => void;
}) {
  const q = Number(item.quantity);
  const label = `${fmtQty(q)}${item.unit ? ` ${item.unit}` : ""}`;

  if (mode === "planning") {
    return <PlanningRow item={item} label={label} q={q} categories={categories} size={size}
      onQty={onQty} onCategory={onCategory} onRemove={onRemove} onRename={onRename} />;
  }

  const id = `item-${item.id}`;
  const st = LIST_SIZE_STYLES[size];
  return (
    <li>
      {/* the whole row is the checkbox's label, so the tap target is big */}
      <label htmlFor={id} className={cn("flex w-full items-center rounded-[inherit] px-4", st.row, mode === "shopping" && "cursor-pointer active:bg-muted")}>
        <Checkbox id={id} checked={item.checked} disabled={mode === "done"} onCheckedChange={onToggle}
          className={cn(st.check, "disabled:cursor-default disabled:opacity-100")} />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate", st.text, item.checked && mode === "shopping" && "text-muted-foreground line-through")}>{item.name}</span>
          {who && <span className="text-muted-foreground block text-xs">by {who}</span>}
        </span>
        {q !== 1 || item.unit ? <Badge variant="secondary" className="tabular-nums">×{label}</Badge> : null}
        {item.line_total != null && <span className="text-sm font-medium tabular-nums">{money(item.line_total)}</span>}
      </label>
    </li>
  );
}

/** Planning row: press-and-hold (or mouse-drag) the name to reorder / move to another category. */
const REVEAL = 88; // px the row slides open to show the Delete button

function PlanningRow({ item, label, q, categories, size, onQty, onCategory, onRemove, onRename }: {
  item: ListItem; label: string; q: number; categories: Category[]; size: ListSize;
  onQty: (q: number) => void; onCategory: (c: string | null) => void; onRemove: () => void;
  onRename: (name: string) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });
  const st = LIST_SIZE_STYLES[size];

  // tap the name to rename it; press-and-hold (touch) or drag (mouse) still reorders
  const [editing, setEditing] = useState(false);
  // a drag ends with a click on the name — don't treat that as "rename"
  const dragged = useRef(false);
  useEffect(() => {
    if (isDragging) { dragged.current = true; return; }
    const t = setTimeout(() => { dragged.current = false; }, 150);
    return () => clearTimeout(t);
  }, [isDragging]);
  function onNameClick() {
    if (dragged.current) { dragged.current = false; return; }
    setEditing(true);
  }

  // ---- swipe left to delete (touch only; mouse users keep the ✕ button) ----
  const [dx, setDx] = useState(0);          // current slide offset (≤ 0)
  const [settling, setSettling] = useState(false); // animate snaps, not finger-follow
  const rowRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; base: number; swiping: boolean; moved: boolean } | null>(null);

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType !== "touch" || isDragging) return;
    gesture.current = { x: e.clientX, y: e.clientY, base: dx, swiping: false, moved: false };
    setSettling(false);
  }
  function onPointerMove(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g || isDragging) return;
    const mx = e.clientX - g.x, my = e.clientY - g.y;
    if (!g.swiping) {
      if (Math.abs(mx) < 8) return;
      if (Math.abs(my) > Math.abs(mx)) { gesture.current = null; return; } // vertical: let the page scroll
      g.swiping = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    g.moved = true;
    const width = rowRef.current?.offsetWidth ?? 360;
    setDx(Math.max(-width, Math.min(0, g.base + mx)));
  }
  function onPointerUp() {
    const g = gesture.current;
    gesture.current = null;
    if (!g?.swiping) return;
    const width = rowRef.current?.offsetWidth ?? 360;
    setSettling(true);
    if (dx < -width * 0.55) { setDx(-width); setTimeout(onRemove, 180); } // long swipe: delete
    else setDx(dx < -REVEAL / 2 ? -REVEAL : 0);                            // short: open or close
  }
  // after a swipe, swallow the click so it doesn't press a button under the finger;
  // and tapping an open row closes it
  function onClickCapture(e: React.MouseEvent) {
    if (gesture.current?.moved || dx !== 0) {
      e.preventDefault(); e.stopPropagation();
      if (dx !== 0 && !gesture.current) { setSettling(true); setDx(0); }
    }
  }

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("relative overflow-hidden",
        isDragging && "z-10 rounded-lg shadow-lg ring-1 ring-border")}>
      {/* revealed behind the row as it slides left (only drawn while open, so no red edge at rounded corners) */}
      <div aria-hidden={dx === 0} className={cn("absolute inset-0 flex items-center justify-end", dx !== 0 && "bg-destructive")}>
        <button type="button" tabIndex={dx === 0 ? -1 : 0} onClick={onRemove}
          className={cn("flex h-full items-center justify-center gap-1.5 text-sm font-medium text-white", dx === 0 && "invisible")}
          style={{ width: Math.max(REVEAL, -dx) }}>
          <Trash2 className="size-4" /> Delete
        </button>
      </div>
      <div ref={rowRef}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onPointerCancel={() => { gesture.current = null; setSettling(true); setDx(dx < -REVEAL / 2 ? -REVEAL : 0); }}
        onClickCapture={onClickCapture}
        style={{ transform: `translateX(${dx}px)`, transition: settling ? "transform 180ms ease-out" : undefined }}
        className={cn("relative flex touch-pan-y items-center gap-1 bg-card pr-2 pl-1", st.planRow)}>
        <CategoryPicker item={item} categories={categories} onChange={onCategory} className={st.icon} />
        {editing ? (
          <Input autoFocus defaultValue={item.name} maxLength={120} aria-label="Item name" enterKeyHint="done"
            className={cn("h-8 min-w-0 flex-1 px-2", st.text)}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => { onRename(e.target.value); setEditing(false); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") { e.currentTarget.value = item.name; e.currentTarget.blur(); }
            }} />
        ) : (
          <span ref={setActivatorNodeRef} {...attributes} {...listeners} onClick={onNameClick}
            aria-label={`${item.name}. Tap to rename, press and hold to move`}
            className={cn("min-w-0 flex-1 cursor-grab truncate select-none [-webkit-touch-callout:none] active:cursor-grabbing", st.text)}>
            {item.name}
          </span>
        )}
        <div className="flex items-center rounded-lg border">
          <Button variant="ghost" size="icon-sm" className={st.step} aria-label="Decrease" disabled={q <= 1}
            onClick={() => q > 1 && onQty(q - 1)}><Minus /></Button>
          <span className={cn("px-1 text-center tabular-nums", st.qty)}>{label}</span>
          <Button variant="ghost" size="icon-sm" className={st.step} aria-label="Increase" onClick={() => onQty(q + 1)}><Plus /></Button>
        </div>
        {/* touchscreens swipe instead (✕ kept for screen readers); mouse/trackpad users see it */}
        <Button variant="ghost" size="icon" className={cn("text-muted-foreground pointer-coarse:sr-only", st.icon)}
          aria-label={`Remove ${item.name}`} onClick={onRemove}>
          <X />
        </Button>
      </div>
    </li>
  );
}

/** Tag icon over an invisible native <select>: iOS shows its own picker wheel. */
function CategoryPicker({ item, categories, onChange, className }: {
  item: ListItem; categories: Category[]; onChange: (c: string | null) => void; className?: string;
}) {
  const cat = categories.find((c) => c.id === item.category_id) ?? null;
  const shown = cat ?? UNCATEGORISED;
  return (
    <label className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "text-muted-foreground relative overflow-hidden", className)}>
      <Tag aria-hidden />
      <select value={cat?.id ?? ""} onChange={(e) => onChange(e.target.value || null)}
        aria-label={`Category for ${item.name}: ${shown.name}`}
        className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0">
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        <option value="">{UNCATEGORISED.name}</option>
      </select>
    </label>
  );
}
