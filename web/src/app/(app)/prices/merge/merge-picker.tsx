"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Merge, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { mergeItems } from "../../../actions";

export interface HouseholdItem {
  /** itemKey() of its name */
  key: string;
  name: string;
  /** times on a list */
  listed: number;
  /** times on a confirmed receipt */
  bought: number;
}

/** "Bought 3× · on 5 lists": tells apart the name that's used from the one typed once */
function used(i: HouseholdItem): string {
  const parts = [
    i.bought > 0 && `bought ${i.bought}×`,
    i.listed > 0 && `on ${i.listed} list${i.listed === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" · ");
  return parts.charAt(0).toUpperCase() + parts.slice(1);
}

/** Every item the household has used, to tick the ones that are the same, then pick the name to keep. */
export function MergePicker({ items, picked: initial }: { items: HouseholdItem[]; picked: string[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>(initial);
  const [query, setQuery] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [keep, setKeep] = useState("");
  const [saving, setSaving] = useState(false);

  const chosen = useMemo(() => picked.flatMap((key) => items.find((i) => i.key === key) ?? []), [picked, items]);
  const q = query.trim().toLowerCase();
  const shown = items.filter((i) => q.split(/\s+/).every((w) => i.name.toLowerCase().includes(w)));

  function toggle(key: string) {
    setPicked((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  }

  function choose() {
    // most likely the one used most
    const [most] = [...chosen].sort((a, b) => b.bought + b.listed - a.bought - a.listed);
    setKeep(most.key);
    setChoosing(true);
  }

  async function merge() {
    const kept = chosen.find((i) => i.key === keep);
    if (!kept) return;
    setSaving(true);
    let res: Awaited<ReturnType<typeof mergeItems>>;
    try {
      res = await mergeItems(chosen.map((i) => i.name), kept.name);
    } catch {
      res = { error: "Check your connection and try again." };
    }
    setSaving(false);
    if ("error" in res) {
      toast.error(`Couldn't merge them. ${res.error}`);
      router.refresh(); // another phone may have changed them
      return;
    }
    setChoosing(false);
    setPicked([]);
    setQuery("");
    const others = chosen.filter((i) => i.key !== keep).map((i) => i.name).join(", ");
    toast.success(`${others} merged into ${kept.name}`);
    router.replace("/prices/merge"); // without ?item=, which is done
    router.refresh();
  }

  if (items.length < 2) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon"><Merge /></EmptyMedia>
          <EmptyTitle>Nothing to merge yet</EmptyTitle>
          <EmptyDescription>Items from your lists and receipts appear here.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <>
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9"
          placeholder="Search item, e.g. susu" aria-label="Search item" autoComplete="off" />
      </div>

      {shown.length > 0 ? (
        <ul aria-label="Items" className="bg-card divide-y overflow-hidden rounded-xl border">
          {shown.map((i) => (
            <li key={i.key}>
              <label className="active:bg-muted flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2">
                <Checkbox checked={picked.includes(i.key)} onCheckedChange={() => toggle(i.key)} />
                <ItemText item={i} />
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground py-4 text-center text-sm">No item matches “{query.trim()}”.</p>
      )}

      {/* says which are picked, as a new search can hide them in the list */}
      {chosen.length > 0 && (
        <div className="sticky bottom-[calc(var(--nav-total)+0.5rem)] pb-2">
          <section aria-label="Picked" className="bg-popover flex items-center gap-3 rounded-xl border py-2.5 pr-2.5 pl-4 shadow-lg">
            <p className="min-w-0 flex-1 text-sm">
              <span className="line-clamp-2 font-medium">{chosen.map((i) => i.name).join(", ")}</span>
              {chosen.length < 2 && <span className="text-muted-foreground block">Pick the other name for it</span>}
            </p>
            <Button className="shrink-0" disabled={chosen.length < 2} onClick={choose}>
              {chosen.length < 2 ? "Merge" : `Merge ${chosen.length} items`}
            </Button>
          </section>
        </div>
      )}

      <Dialog open={choosing} onOpenChange={(o) => { if (!saving) setChoosing(o); }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Which name do you want to keep?</DialogTitle>
            <DialogDescription>
              Lists, prices and spending under the other name{chosen.length > 2 ? "s" : ""} move to it, for everyone in the household.
            </DialogDescription>
          </DialogHeader>
          <RadioGroup value={keep} onValueChange={setKeep} disabled={saving} aria-label="Name to keep"
            className="bg-card max-h-[45dvh] gap-0 divide-y overflow-y-auto rounded-xl border">
            {chosen.map((i) => (
              <label key={i.key} className="active:bg-muted flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                <RadioGroupItem value={i.key} />
                <ItemText item={i} />
              </label>
            ))}
          </RadioGroup>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setChoosing(false)}>Cancel</Button>
            <Button disabled={saving} onClick={merge}>
              {saving ? <><Loader2 className="animate-spin" /> Merging…</> : "Merge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ItemText({ item }: { item: HouseholdItem }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate">{item.name}</span>
      <span className="text-muted-foreground block text-xs">{used(item)}</span>
    </span>
  );
}
