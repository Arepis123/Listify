"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/confirm-dialog";

export function CategoriesEditor({ householdId, initial }: { householdId: string; initial: Category[] }) {
  const supabase = createClient();
  const router = useRouter();
  const [cats, setCats] = useState(initial);
  const [newName, setNewName] = useState("");

  function fail(msg: string, rollback: () => void) {
    rollback();
    toast.error(msg);
  }

  async function rename(c: Category, raw: string) {
    const name = raw.trim().slice(0, 40);
    if (!name || name === c.name) return;
    const prev = cats;
    setCats((cur) => cur.map((x) => (x.id === c.id ? { ...x, name } : x)));
    const { error } = await supabase.from("categories").update({ name }).eq("id", c.id);
    if (error) fail("Couldn't rename category", () => setCats(prev));
    else router.refresh();
  }

  // stable id so server and browser render the same accessibility ids (avoids a hydration warning)
  const dndId = useId();
  const sensors = useSensors(
    // mouse: start after a small move; touch: short press on the handle, so scrolling still works
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = cats.findIndex((c) => c.id === active.id);
    const to = cats.findIndex((c) => c.id === over.id);
    if (from < 0 || to < 0) return;
    const prev = cats;
    const next = arrayMove(cats, from, to);
    // renumber everything so positions stay unique even after deletes
    const renumbered = next.map((c, i) => ({ ...c, position: i + 1 }));
    setCats(renumbered);
    const changed = renumbered.filter((c) => prev.find((p) => p.id === c.id)?.position !== c.position);
    const results = await Promise.all(changed.map((c) =>
      supabase.from("categories").update({ position: c.position }).eq("id", c.id)));
    if (results.some((r) => r.error)) fail("Couldn't reorder", () => setCats(prev));
    else router.refresh();
  }

  async function remove(c: Category) {
    const prev = cats;
    setCats((cur) => cur.filter((x) => x.id !== c.id));
    const { error } = await supabase.from("categories").delete().eq("id", c.id);
    if (error) fail("Couldn't delete category", () => setCats(prev));
    else router.refresh();
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim().slice(0, 40);
    if (!name) return;
    const position = Math.max(0, ...cats.map((c) => c.position)) + 1;
    const { data, error } = await supabase.from("categories")
      .insert({ household_id: householdId, name, position })
      .select().single();
    if (error || !data) return fail("Couldn't add category", () => {});
    setCats((cur) => [...cur, data as Category]);
    setNewName("");
    router.refresh();
  }

  return (
    // collapsed by default so a long category list doesn't take over Settings
    <Accordion type="single" collapsible className="rounded-xl border bg-card text-card-foreground">
      <AccordionItem value="categories">
        <AccordionTrigger className="min-w-0 items-center gap-3 px-4 py-4 hover:no-underline">
          <span className="min-w-0 flex-1">
            <span className="block text-base font-medium">Categories</span>
            {/* <span className="text-muted-foreground block truncate text-sm font-normal">
              {cats.length === 0 ? "None yet" : `${cats.length} · ${cats.map((c) => c.name).join(", ")}`}
            </span> */}
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-4 pb-4">
        <p className="text-muted-foreground mb-2 text-sm">
          Lists are grouped in this order — drag the handle on the left to match your usual store walk. Tap a name to rename it.
        </p>
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
          <SortableContext items={cats.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            <ul className="divide-y">
              {cats.map((c) => (
                <SortableRow key={c.id} category={c} onRename={(v) => rename(c, v)} onRemove={() => remove(c)} />
              ))}
              {cats.length === 0 && (
                <li className="text-muted-foreground py-3 text-sm">No categories — every item will show under “No category”.</li>
              )}
            </ul>
          </SortableContext>
        </DndContext>

        <form onSubmit={add} className="mt-3 flex items-center gap-2">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40}
            placeholder="New category, e.g. Kuih" enterKeyHint="done" />
          <Button className="shrink-0" disabled={!newName.trim()}><Plus /> Add</Button>
        </form>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

function SortableRow({ category: c, onRename, onRemove }: {
  category: Category; onRename: (name: string) => void; onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: c.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("relative flex items-center gap-1 bg-card py-1",
        isDragging && "z-10 rounded-lg shadow-lg ring-1 ring-border")}>
      {/* only the handle starts a drag, so the name field and page scroll keep working */}
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
        aria-label={`Reorder ${c.name}`}
        className="text-muted-foreground flex size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-md active:cursor-grabbing">
        <GripVertical className="size-4" />
      </button>
      <Input key={c.name} defaultValue={c.name} maxLength={40} aria-label="Category name"
        className="min-w-0 flex-1 border-transparent bg-transparent px-2 shadow-none dark:bg-transparent"
        enterKeyHint="done"
        onBlur={(e) => onRename(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      <ConfirmDialog
        title={`Delete “${c.name}”?`}
        description="Items in it move to “No category”. They aren't deleted."
        onConfirm={onRemove}
        trigger={
          <Button type="button" variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive"
            aria-label={`Delete ${c.name}`}>
            <Trash2 />
          </Button>
        } />
    </li>
  );
}
