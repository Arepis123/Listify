"use client";

import { useMemo, useState } from "react";
import { type PastedItem, foldInto, parseList } from "@/lib/entry";
import { qty as fmtQty } from "@/lib/format";
import { type Known, itemKey } from "@/lib/item-names";
import type { ListItem } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

/**
 * Paste a whole list (a WhatsApp message, a note): the items found in it are shown as they'll be
 * added, updating as the text is edited. Untick any that aren't wanted. Ones on the list already
 * aren't added twice; at most their amount goes up. Mount it to open it.
 */
export function PasteDialog({ initialText, known, items, onAdd, onClose }: {
  initialText: string;
  known: Known[];
  /** what's on the list now */
  items: ListItem[];
  onAdd: (picked: PastedItem[]) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initialText);
  // by name and unit, so editing the text doesn't tick them again
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const rows = useMemo(() => parseList(text, known).map((item) => {
    const there = items.find((i) => itemKey(i.name) === itemKey(item.name));
    const change = there ? foldInto(there, item) : null;
    return {
      item, there, change, key: `${itemKey(item.name)}|${item.unit ?? ""}`,
      /** it's on the list just like this: nothing to add */
      same: !!change && Object.keys(change).length === 0,
    };
  }), [text, known, items]);
  const picked = rows.filter((r) => !r.same && !skipped.has(r.key));
  const fresh = picked.filter((r) => !r.there).length;
  const label = !picked.length ? "Add items" : !fresh ? "Update list" : `Add ${fresh} item${fresh === 1 ? "" : "s"}`;

  function toggle(key: string) {
    setSkipped((cur) => {
      const next = new Set(cur);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent showCloseButton={false}
        // opened with text: leave the keyboard down, so the items found can be seen
        onOpenAutoFocus={(e) => { if (initialText) e.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>Paste a list</DialogTitle>
          <DialogDescription>One item per line, or separated by commas.</DialogDescription>
        </DialogHeader>
        <Textarea value={text} rows={4} maxLength={10_000} aria-label="Items" className="max-h-32 resize-none"
          placeholder={"2 susu\nayam 1kg\nroti (gardenia)"}
          onChange={(e) => setText(e.target.value)}
          // pasted: put the keyboard away, so the items found can be seen
          onPaste={(e) => { const el = e.currentTarget; setTimeout(() => el.blur()); }} />
        {rows.length > 0 ? (
          <ul aria-label="Items found" className="bg-card max-h-[38dvh] divide-y overflow-y-auto rounded-xl border">
            {rows.map(({ item, there, change, key, same }) => (
              <li key={key}>
                <label className="active:bg-muted flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 has-disabled:cursor-default">
                  <Checkbox checked={!same && !skipped.has(key)} disabled={same} onCheckedChange={() => toggle(key)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{there?.name ?? item.name}</span>
                    {item.note && <span className="text-muted-foreground block truncate text-xs">{item.note}</span>}
                    {there && (
                      <span className="text-muted-foreground block text-xs">
                        {same ? `Already on the list (×${fmtQty(there.quantity)}${there.unit ? ` ${there.unit}` : ""})`
                          : change?.quantity ? `On the list: ×${fmtQty(there.quantity)} becomes ×${fmtQty(change.quantity)}`
                          : "On the list: adds the note"}
                      </span>
                    )}
                  </span>
                  {(item.quantity !== 1 || item.unit) && (
                    <Badge variant="secondary" className="tabular-nums">×{fmtQty(item.quantity)}{item.unit ? ` ${item.unit}` : ""}</Badge>
                  )}
                </label>
              </li>
            ))}
          </ul>
        ) : text.trim() !== "" && (
          <p className="text-muted-foreground">No items found in this text.</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={picked.length === 0} onClick={() => onAdd(picked.map((r) => r.item))}>
            {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
