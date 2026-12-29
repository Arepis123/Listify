"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { qty as fmtQty } from "@/lib/format";
import type { List, ListItem } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { moveUnboughtItems } from "../../../actions";

export type Unbought = Pick<ListItem, "id" | "name" | "quantity" | "unit">;

const NEW_LIST = "__new__";

/**
 * Items on a trip that were never ticked (not bought): move them to a list for next time, a new
 * one or one still being planned or shopped. All are picked to start with; untick any no longer
 * needed. They leave the trip, which keeps only what was bought. Shown after confirming a receipt
 * and from a past trip. Mount it to open it; `onClose` is "Not now" (or Esc, or a tap outside).
 */
export function UnboughtDialog({ householdId, listId, items, onClose, onMoved, onAnotherReceipt, closeLabel = "Not now" }: {
  householdId: string;
  /** the trip the items are on */
  listId: string;
  items: Unbought[];
  onClose: () => void;
  /** moved: the list they're on now */
  onMoved: (listId: string) => void;
  /** the trip has a receipt that isn't scanned yet: these may be on it */
  onAnotherReceipt?: () => void;
  closeLabel?: string;
}) {
  const [picked, setPicked] = useState(() => new Set(items.map((i) => i.id)));
  const [target, setTarget] = useState(NEW_LIST);
  const [lists, setLists] = useState<Pick<List, "id" | "title" | "status">[]>([]);
  const [moving, setMoving] = useState(false);
  const [open, setOpen] = useState(true);

  // lists they could go to: the ones on the Lists page that aren't finished, newest first
  useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await createClient().from("lists").select("id, title, status")
        .eq("household_id", householdId).neq("status", "done").neq("id", listId)
        .order("created_at", { ascending: false }).limit(50);
      if (live && data) setLists(data as Pick<List, "id" | "title" | "status">[]);
    })();
    return () => { live = false; };
  }, [householdId, listId]);

  function close() {
    setOpen(false);
    onClose();
  }

  function toggle(id: string) {
    setPicked((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function move() {
    setMoving(true);
    let res: Awaited<ReturnType<typeof moveUnboughtItems>>;
    try {
      res = await moveUnboughtItems(listId, items.filter((i) => picked.has(i.id)).map((i) => i.id),
        target === NEW_LIST ? undefined : target);
    } catch {
      res = { error: "Check your connection and try again." };
    }
    if ("error" in res) {
      setMoving(false);
      toast.error(`Couldn't move the items. ${res.error}`);
      return;
    }
    toast.success(`${res.moved} item${res.moved === 1 ? "" : "s"} moved to ${res.title}`, {
      description: res.already.length
        ? `${res.already.join(", ")} ${res.already.length === 1 ? "was" : "were"} on it already.`
        : undefined,
    });
    onMoved(res.id);
  }

  const n = picked.size;
  const all = n === items.length;
  const label = target === NEW_LIST
    ? (all ? "Create new list" : `Create list with ${n}`)
    : (all ? "Add to list" : `Add ${n} to list`);

  return (
    // closing it is "Not now"; never while the items are being moved
    <Dialog open={open} onOpenChange={(o) => { if (!o && !moving) close(); }}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{items.length === 1 ? "1 item wasn't bought" : `${items.length} items weren't bought`}</DialogTitle>
          <DialogDescription>
            Move {items.length === 1 ? "it" : "them"} to a list for next time? This trip keeps what you bought.
          </DialogDescription>
          {onAnotherReceipt && (
            <Button variant="link" className="h-auto w-fit justify-start p-0 text-left whitespace-normal underline" disabled={moving} onClick={onAnotherReceipt}>
              On another receipt? Add that one first
            </Button>
          )}
        </DialogHeader>
        <ul className="bg-card max-h-[40vh] divide-y overflow-y-auto rounded-xl border">
          {items.map((i) => {
            const q = Number(i.quantity);
            return (
              <li key={i.id}>
                <label className="active:bg-muted flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                  <Checkbox checked={picked.has(i.id)} disabled={moving} onCheckedChange={() => toggle(i.id)} />
                  <span className="min-w-0 flex-1 truncate">{i.name}</span>
                  {(q !== 1 || i.unit) && (
                    <Badge variant="secondary" className="tabular-nums">×{fmtQty(q)}{i.unit ? ` ${i.unit}` : ""}</Badge>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
        {lists.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor="unbought-target">Move to</Label>
            <NativeSelect id="unbought-target" className="w-full" value={target} disabled={moving}
              onChange={(e) => setTarget(e.target.value)}>
              <NativeSelectOption value={NEW_LIST}>A new list</NativeSelectOption>
              {lists.map((l) => (
                <NativeSelectOption key={l.id} value={l.id}>
                  {l.title}{l.status === "shopping" ? " (shopping now)" : ""}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={moving} onClick={close}>{closeLabel}</Button>
          <Button disabled={moving || n === 0} onClick={move}>
            {moving ? <><Loader2 className="animate-spin" /> Moving…</> : label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
