"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { money, qty as fmtQty } from "@/lib/format";
import type { List, ListItem, Receipt } from "@/lib/types";
import { deleteList } from "../../../actions";

interface Props {
  initialList: List;
  initialItems: ListItem[];
  receipt: Receipt | null;
  suggestions: string[];
  userId: string;
  memberNames: Record<string, string>;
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

export function ListView({ initialList, initialItems, receipt, suggestions, userId, memberNames }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const [list, setList] = useState(initialList);
  const [items, setItems] = useState(initialItems);
  const [entry, setEntry] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const mode = list.status;

  // ---- live sync with other household members ----
  useEffect(() => {
    const channel = supabase
      .channel(`list:${list.id}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "list_items", filter: `list_id=eq.${list.id}` },
        (payload: RealtimePostgresChangesPayload<ListItem>) => {
          setItems((cur) => {
            if (payload.eventType === "DELETE") return cur.filter((i) => i.id !== (payload.old as ListItem).id);
            const row = payload.new as ListItem;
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

  const sorted = useMemo(() => {
    const byPos = [...items].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
    if (mode === "planning") return byPos;
    return [...byPos.filter((i) => !i.checked), ...byPos.filter((i) => i.checked)];
  }, [items, mode]);

  const checkedCount = items.filter((i) => i.checked).length;
  const spent = items.reduce((s, i) => s + Number(i.line_total ?? 0), 0);
  const onList = useMemo(() => new Set(items.map((i) => i.name.toLowerCase())), [items]);
  const quickAdds = suggestions
    .filter((s) => !onList.has(s.toLowerCase()))
    .filter((s) => !entry || s.toLowerCase().includes(entry.trim().toLowerCase()))
    .slice(0, 10);

  function fail(msg: string, rollback: () => void) {
    rollback();
    setError(msg);
    setTimeout(() => setError(null), 4000);
  }

  async function addItem(raw: string) {
    if (!raw.trim()) return;
    const parsed = parseEntry(raw);
    const temp: ListItem = {
      id: crypto.randomUUID(), list_id: list.id, household_id: list.household_id,
      name: parsed.name, quantity: parsed.quantity, unit: parsed.unit, note: null,
      checked: false, checked_by: null, checked_at: null, unit_price: null, line_total: null,
      position: Math.max(0, ...items.map((i) => i.position)) + 1, created_at: new Date().toISOString(),
    };
    setItems((cur) => [...cur, temp]);
    setEntry("");
    inputRef.current?.focus();
    const { id, list_id, household_id, name, quantity, unit, position } = temp;
    const { error } = await supabase.from("list_items")
      .insert({ id, list_id, household_id, name, quantity, unit, position });
    if (error) fail(`Couldn't add "${name}"`, () => setItems((cur) => cur.filter((i) => i.id !== temp.id)));
  }

  async function patchItem(item: ListItem, patch: Partial<ListItem>) {
    setItems((cur) => cur.map((i) => (i.id === item.id ? { ...i, ...patch } : i)));
    const { error } = await supabase.from("list_items").update(patch).eq("id", item.id);
    if (error) fail("Couldn't save — check your connection", () =>
      setItems((cur) => cur.map((i) => (i.id === item.id ? item : i))));
  }

  function toggle(item: ListItem) {
    if (navigator.vibrate) navigator.vibrate(10);
    const checked = !item.checked;
    patchItem(item, {
      checked,
      checked_by: checked ? userId : null,
      checked_at: checked ? new Date().toISOString() : null,
    });
  }

  async function removeItem(item: ListItem) {
    setItems((cur) => cur.filter((i) => i.id !== item.id));
    const { error } = await supabase.from("list_items").delete().eq("id", item.id);
    if (error) fail("Couldn't delete", () => setItems((cur) => [...cur, item]));
  }

  async function setStatus(status: List["status"]) {
    const prev = list;
    const patch = { status, completed_at: status === "done" ? new Date().toISOString() : null };
    setList({ ...list, ...patch });
    const { error } = await supabase.from("lists").update(patch).eq("id", list.id);
    if (error) fail("Couldn't update list", () => setList(prev));
    else startTransition(() => router.refresh());
  }

  async function finishShopping() {
    await setStatus("done");
    router.push(`/lists/${list.id}/receipt`);
  }

  return (
    <main className="px-4 pt-4">
      <header className="mb-4 flex items-start gap-2">
        <Link href="/" className="btn btn-ghost btn-circle btn-sm shrink-0" aria-label="Back">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M15 18l-6-6 6-6" /></svg>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold">{list.title}</h1>
          <p className="text-base-content/60 text-sm">
            {mode === "planning" && `${items.length} item${items.length === 1 ? "" : "s"} · planning`}
            {mode === "shopping" && `${checkedCount} of ${items.length} in trolley`}
            {mode === "done" && (spent > 0 ? `Spent ${money(spent)}${list.store_name ? ` at ${list.store_name}` : ""}` : "Shopping done")}
          </p>
        </div>
        <div className={`dropdown dropdown-end ${menuOpen ? "dropdown-open" : ""}`}>
          <button className="btn btn-ghost btn-circle btn-sm" aria-label="More" onClick={() => setMenuOpen((o) => !o)}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
          </button>
          {menuOpen && (
            <ul className="menu dropdown-content rounded-box border border-base-300 bg-base-100 z-10 mt-1 w-52 p-1 shadow-lg">
              {mode !== "planning" && (
                <li><button onClick={() => { setMenuOpen(false); setStatus("planning"); }}>Back to planning</button></li>
              )}
              <li>
                <form action={deleteList.bind(null, list.id)} className="p-0"
                  onSubmit={(e) => { if (!confirm("Delete this list?")) e.preventDefault(); }}>
                  <button className="text-error w-full px-3 py-1.5 text-left">Delete list</button>
                </form>
              </li>
            </ul>
          )}
        </div>
      </header>

      {mode === "shopping" && items.length > 0 && (
        <progress className="progress progress-primary mb-4 w-full" value={checkedCount} max={items.length} />
      )}

      {mode !== "done" && (
        <form onSubmit={(e) => { e.preventDefault(); addItem(entry); }} className="mb-3">
          <div className="flex gap-2">
            <input ref={inputRef} value={entry} onChange={(e) => setEntry(e.target.value)}
              placeholder={mode === "shopping" ? "Forgot something?" : "Add item, e.g. 2 milk"}
              className="input w-full" enterKeyHint="done" autoComplete="off" />
            <button className="btn btn-primary shrink-0" disabled={!entry.trim()}>Add</button>
          </div>
          {mode === "planning" && quickAdds.length > 0 && (
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
              {quickAdds.map((s) => (
                <button key={s} type="button" onClick={() => addItem(s)}
                  className="btn btn-sm btn-outline shrink-0 rounded-full border-base-300 font-normal">+ {s}</button>
              ))}
            </div>
          )}
        </form>
      )}

      {items.length === 0 ? (
        <p className="text-base-content/60 py-10 text-center text-sm">Nothing on this list yet.</p>
      ) : (
        <ul className="rounded-box border border-base-300 bg-base-100 divide-y divide-base-300 overflow-hidden">
          {sorted.map((item) => (
            <ItemRow key={item.id} item={item} mode={mode}
              who={item.checked_by && item.checked_by !== userId ? memberNames[item.checked_by] : undefined}
              onToggle={() => toggle(item)}
              onQty={(q) => patchItem(item, { quantity: q })}
              onRemove={() => removeItem(item)} />
          ))}
        </ul>
      )}

      {mode === "done" && spent > 0 && (
        <div className="mt-3 flex justify-between px-1 font-semibold">
          <span>Total</span><span className="tabular-nums">{money(spent)}</span>
        </div>
      )}

      {error && (
        <div className="toast toast-center bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30">
          <div className="alert alert-error text-sm shadow-lg"><span>{error}</span></div>
        </div>
      )}

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mt-6 pb-2">
        {mode === "planning" && items.length > 0 && (
          <button className="btn btn-primary btn-lg btn-block shadow-lg" onClick={() => setStatus("shopping")}>Start shopping</button>
        )}
        {mode === "shopping" && (
          <button className="btn btn-primary btn-lg btn-block shadow-lg" onClick={finishShopping}>
            Finish & scan receipt
          </button>
        )}
        {mode === "done" && (
          <Link href={`/lists/${list.id}/receipt`} className="btn btn-primary btn-lg btn-block shadow-lg">
            {!receipt ? "Scan receipt" : receipt.status === "confirmed" ? "View receipt" : "Continue receipt review"}
          </Link>
        )}
      </div>
    </main>
  );
}

function ItemRow({ item, mode, who, onToggle, onQty, onRemove }: {
  item: ListItem; mode: List["status"]; who?: string;
  onToggle: () => void; onQty: (q: number) => void; onRemove: () => void;
}) {
  const q = Number(item.quantity);
  const label = `${fmtQty(q)}${item.unit ? ` ${item.unit}` : ""}`;

  if (mode === "planning") {
    return (
      <li className="flex items-center gap-2 px-4 py-2.5">
        <span className="min-w-0 flex-1 truncate">{item.name}</span>
        <div className="join">
          <button className="btn btn-sm join-item" aria-label="Decrease" onClick={() => q > 1 && onQty(q - 1)}>−</button>
          <span className="join-item flex min-w-10 items-center justify-center bg-base-200 px-1 text-sm tabular-nums">{label}</span>
          <button className="btn btn-sm join-item" aria-label="Increase" onClick={() => onQty(q + 1)}>+</button>
        </div>
        <button className="btn btn-ghost btn-circle btn-sm text-base-content/60" aria-label={`Remove ${item.name}`} onClick={onRemove}>✕</button>
      </li>
    );
  }

  return (
    <li>
      <button onClick={mode === "shopping" ? onToggle : undefined} disabled={mode === "done"}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-base-200 disabled:active:bg-transparent">
        <input type="checkbox" readOnly tabIndex={-1} checked={item.checked}
          className="checkbox checkbox-primary pointer-events-none rounded-full" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${item.checked && mode === "shopping" ? "text-base-content/60 line-through" : ""}`}>{item.name}</span>
          {who && <span className="text-base-content/60 block text-xs">by {who}</span>}
        </span>
        {q !== 1 || item.unit ? <span className="text-base-content/60 text-sm tabular-nums">×{label}</span> : null}
        {item.line_total != null && <span className="text-sm font-medium tabular-nums">{money(item.line_total)}</span>}
      </button>
    </li>
  );
}
