"use client";

import { useId, useState } from "react";
import {
  DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { ChevronDown, RotateCcw, Weight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UNCATEGORISED } from "@/lib/categories";
import type { Category, ListItem } from "@/lib/types";
import { ItemRow } from "../../lists/[id]/item-row";

// Examples to try, made of the app's own list rows. Nothing here is saved or sent.
// No <p> in here: the accordion they're shown in gives every <p> a margin.

const CATEGORIES: Category[] = [
  { id: "fruit", household_id: "", name: "Fruit & Veg", slug: null, position: 1 },
  { id: "dairy", household_id: "", name: "Dairy & Chilled", slug: null, position: 2 },
];

const item = (id: string, name: string, category_id: string, more: Partial<ListItem> = {}): ListItem => ({
  id: `practice-${id}`, list_id: "", household_id: "", name, quantity: 1, unit: null, note: null, category_id,
  checked: false, checked_by: null, checked_at: null, unit_price: null, line_total: null, position: 0, created_at: "", ...more,
});
const ITEMS = [
  item("bananas", "Bananas", "fruit", { quantity: 6 }),
  item("bayam", "Bayam", "fruit"),
  item("milk", "Milk", "dairy", { quantity: 2, note: "the blue packet" }),
  item("eggs", "Eggs", "dairy"),
];

function Frame({ hint, onReset, children }: { hint: string; onReset?: () => void; children: React.ReactNode }) {
  return (
    <div className="bg-muted/40 rounded-xl border border-dashed p-3">
      <div className="mb-2.5 flex min-h-7 items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs">{hint}</span>
        {onReset && <Button variant="ghost" size="xs" className="text-muted-foreground shrink-0" onClick={onReset}><RotateCcw /> Start over</Button>}
      </div>
      {children}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="text-muted-foreground mb-1.5 px-1 text-xs font-medium tracking-wider uppercase">{title}</h3>
      <ul className="bg-card divide-y rounded-xl border [&>li:first-child]:rounded-t-xl [&>li:last-child]:rounded-b-xl">{children}</ul>
    </section>
  );
}

/** A list being planned: tap, hold, drag and swipe as on a real one. */
export function PlanPractice() {
  const [items, setItems] = useState(ITEMS);
  const dndId = useId();
  // as on a real list: press and hold on a phone, drag with a mouse
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const change = (id: string, patch: Partial<ListItem>) =>
    setItems((cur) => cur.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  const sections = [...CATEGORIES, { ...UNCATEGORISED, id: null }]
    .map((c) => ({ id: c.id, name: c.name, items: items.filter((i) => i.category_id === c.id) }))
    .filter((s) => s.items.length);
  const shown = sections.flatMap((s) => s.items);

  function onDragEnd({ active, over }: DragEndEvent) {
    const from = shown.findIndex((i) => i.id === active.id), to = shown.findIndex((i) => i.id === over?.id);
    if (from < 0 || to < 0 || from === to) return;
    const { category_id } = shown[to]; // among another category's items: it joins them
    setItems(arrayMove(shown, from, to).map((i) => (i.id === active.id ? { ...i, category_id } : i)));
  }

  return (
    <Frame hint="Try it here. Nothing is saved." onReset={items === ITEMS ? undefined : () => setItems(ITEMS)}>
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} modifiers={[restrictToVerticalAxis]}>
        <SortableContext items={shown.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-3">
            {sections.map((s) => (
              <Section key={s.name} title={s.name}>
                {s.items.map((i) => (
                  <ItemRow key={i.id} item={i} mode="planning" categories={CATEGORIES} size="default" onToggle={() => {}}
                    onQty={(quantity) => change(i.id, { quantity })} onCategory={(category_id) => change(i.id, { category_id })}
                    onRemove={() => setItems((cur) => cur.filter((x) => x.id !== i.id))}
                    onEdit={(name, note) => change(i.id, { name: name.trim() || i.name, note: note.trim() || null })} />
                ))}
              </Section>
            ))}
            {items.length === 0 && <div className="text-muted-foreground py-6 text-center text-sm">All deleted. Tap Start over to try again.</div>}
          </div>
        </SortableContext>
      </DndContext>
    </Frame>
  );
}

/** A list being shopped: tick items and see them move to the trolley. */
export function ShopPractice() {
  const [items, setItems] = useState(ITEMS);
  const toggle = (id: string) => setItems((cur) => cur.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i)));
  const sections = [
    ...CATEGORIES.map((c) => ({ title: c.name, items: items.filter((i) => !i.checked && i.category_id === c.id) })),
    { title: "In trolley", items: items.filter((i) => i.checked) },
  ].filter((s) => s.items.length);
  return (
    <Frame hint="Try it here. Nothing is saved." onReset={items === ITEMS ? undefined : () => setItems(ITEMS)}>
      <div className="space-y-3">
        {sections.map((s) => (
          <Section key={s.title} title={s.title}>
            {s.items.map((i) => (
              <ItemRow key={i.id} item={i} mode="shopping" categories={CATEGORIES} size="default" onToggle={() => toggle(i.id)}
                onQty={() => {}} onCategory={() => {}} onRemove={() => {}} onEdit={() => {}} />
            ))}
          </Section>
        ))}
      </div>
    </Frame>
  );
}

const PARTS = ["What the receipt says", "The item on your list", "The price", "Sold by weight"];

/** One line of a receipt being checked, with its parts numbered. A picture: nothing to tap. */
export function ReceiptLineExample() {
  const n = (i: number) => (
    <span aria-hidden className="bg-primary text-primary-foreground flex size-4.5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium">{i}</span>
  );
  return (
    <Frame hint="Example of one line on a receipt">
      <div aria-hidden className="bg-card space-y-2 rounded-xl border p-3">
        <div className="text-muted-foreground flex items-center gap-2 font-mono text-xs">{n(1)} TOMATO CHERRY 250G</div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex h-9 items-center justify-between rounded-md border px-3">Tomatoes <ChevronDown className="text-muted-foreground size-4" /></div>
            {n(2)}
          </div>
          <div className="w-20 space-y-1.5">
            <div className="flex h-9 items-center justify-end rounded-md border px-3 tabular-nums">5.90</div>
            <div className="flex justify-end">{n(3)}</div>
          </div>
          <div className="w-9 space-y-1.5">
            <div className="text-muted-foreground flex h-9 items-center justify-center"><Weight className="size-4" /></div>
            <div className="flex justify-center">{n(4)}</div>
          </div>
        </div>
        <Badge variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-400">Unsure match — please check</Badge>
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        {PARTS.map((p, i) => <li key={p} className="flex items-center gap-1.5">{n(i + 1)} {p}</li>)}
      </ol>
    </Frame>
  );
}
