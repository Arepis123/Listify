"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Tag, Trash2, X } from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { UNCATEGORISED } from "@/lib/categories";
import { NOTE_MAX } from "@/lib/entry";
import { money, qty as fmtQty } from "@/lib/format";
import { LIST_SIZE_STYLES, type ListSize } from "@/lib/list-size";
import type { Category, List, ListItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

/** One item on a list: a row to edit while planning, or to tick while shopping. */
export function ItemRow({ item, mode, categories, size, who, onToggle, onQty, onCategory, onRemove, onEdit }: {
  item: ListItem; mode: List["status"]; categories: Category[]; size: ListSize; who?: string;
  onToggle: () => void; onQty: (q: number) => void; onCategory: (c: string | null) => void; onRemove: () => void;
  onEdit: (name: string, note: string) => void;
}) {
  const q = Number(item.quantity);
  const label = `${fmtQty(q)}${item.unit ? ` ${item.unit}` : ""}`;

  if (mode === "planning") {
    return <PlanningRow item={item} label={label} q={q} categories={categories} size={size}
      onQty={onQty} onCategory={onCategory} onRemove={onRemove} onEdit={onEdit} />;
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
          {item.note && <span className={cn("text-muted-foreground block break-words", st.note)}>{item.note}</span>}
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

function PlanningRow({ item, label, q, categories, size, onQty, onCategory, onRemove, onEdit }: {
  item: ListItem; label: string; q: number; categories: Category[]; size: ListSize;
  onQty: (q: number) => void; onCategory: (c: string | null) => void; onRemove: () => void;
  onEdit: (name: string, note: string) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });
  const st = LIST_SIZE_STYLES[size];

  // tap the item to change its name or note; press-and-hold (touch) or drag (mouse) still reorders
  const [editing, setEditing] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  function onEditKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") { nameRef.current!.value = item.name; noteRef.current!.value = item.note ?? ""; }
    if (e.key === "Escape" || e.key === "Enter") e.currentTarget.blur();
  }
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
          // saved on leaving both fields, not when moving from one to the other
          <div className="min-w-0 flex-1 space-y-1.5 py-0.5" onBlur={(e) => {
            if (e.currentTarget.contains(e.relatedTarget)) return;
            onEdit(nameRef.current!.value, noteRef.current!.value);
            setEditing(false);
          }}>
            <Input ref={nameRef} autoFocus defaultValue={item.name} maxLength={120} aria-label="Item name" enterKeyHint="done"
              className={cn("h-9 px-2", st.text)} onFocus={(e) => e.currentTarget.select()} onKeyDown={onEditKey} />
            <Input ref={noteRef} defaultValue={item.note ?? ""} maxLength={NOTE_MAX} aria-label="Note" enterKeyHint="done"
              placeholder="Note, e.g. the blue packet" autoComplete="off" className="h-9 px-2" onKeyDown={onEditKey} />
          </div>
        ) : (
          <span ref={setActivatorNodeRef} {...attributes} {...listeners} onClick={onNameClick}
            aria-label={`${item.name}${item.note ? `, ${item.note}` : ""}. Tap to rename or add a note, press and hold to move`}
            className={cn("min-w-0 flex-1 cursor-grab select-none [-webkit-touch-callout:none] active:cursor-grabbing", st.text)}>
            <span className="block truncate">{item.name}</span>
            {item.note && <span className={cn("text-muted-foreground line-clamp-2 break-words", st.note)}>{item.note}</span>}
          </span>
        )}
        {/* out of the way while typing, so the name and note have room */}
        <div className={cn("flex items-center rounded-lg border", editing && "hidden")}>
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
