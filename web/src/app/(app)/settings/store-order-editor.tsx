"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { GripVertical, RotateCcw } from "lucide-react";
import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { storeKey } from "@/lib/store-names";
import type { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * One store's aisle order: drag the shared categories into the order you walk that shop. Saved
 * on every move; until then (or after Reset) the store uses the default order.
 */
export function StoreOrderEditor({ householdId, store, categories, hasOwnOrder }: {
  householdId: string;
  store: string;
  /** in this store's current order */
  categories: Category[];
  hasOwnOrder: boolean;
}) {
  const supabase = createClient();
  const router = useRouter();
  const dndId = useId();
  const [cats, setCats] = useState(categories);
  const [own, setOwn] = useState(hasOwnOrder);
  const sensors = useSensors(
    // mouse: start after a small move; touch: short press on the handle, so scrolling still works
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const prev = cats;
    const next = arrayMove(cats, cats.findIndex((c) => c.id === active.id), cats.findIndex((c) => c.id === over.id));
    setCats(next);
    const { error } = await supabase.from("store_layouts").upsert({
      household_id: householdId, store_key: storeKey(store), store_name: store,
      category_ids: next.map((c) => c.id), updated_at: new Date().toISOString(),
    });
    if (error) {
      setCats(prev);
      toast.error("Couldn't save the order. Check your connection.");
      return;
    }
    setOwn(true);
    router.refresh();
  }

  async function reset() {
    const { error } = await supabase.from("store_layouts").delete()
      .eq("household_id", householdId).eq("store_key", storeKey(store));
    if (error) return toast.error("Couldn't remove it. Check your connection.");
    toast.success(`${store} uses the default order again`);
    router.replace("/settings/categories"); // its tab is gone: back to Default
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground px-1 text-sm">
        {own
          ? `Lists for ${store} are grouped in this order.`
          : `${store} uses the default order. Drag to give it its own.`}
      </p>
      <div className="bg-card text-card-foreground rounded-xl border px-4 py-2">
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
          <SortableContext items={cats.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            <ul className="divide-y">
              {cats.map((c) => <Row key={c.id} category={c} />)}
              {cats.length === 0 && <li className="text-muted-foreground py-3 text-sm">No categories yet. Add them under Default.</li>}
            </ul>
          </SortableContext>
        </DndContext>
      </div>
      {own && (
        <Button variant="outline" className="w-full" onClick={reset}>
          <RotateCcw /> Remove {store}&apos;s order
        </Button>
      )}
      <p className="text-muted-foreground px-1 text-xs">
        Categories are shared by all stores: rename, add or delete them under Default.
      </p>
    </div>
  );
}

function Row({ category: c }: { category: Category }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: c.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("bg-card relative flex items-center gap-1 py-1",
        isDragging && "z-10 rounded-lg shadow-lg ring-1 ring-border")}>
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
        aria-label={`Reorder ${c.name}`}
        className="text-muted-foreground flex size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-md active:cursor-grabbing">
        <GripVertical className="size-4" />
      </button>
      <span className="min-w-0 flex-1 truncate px-2 py-2">{c.name}</span>
    </li>
  );
}
