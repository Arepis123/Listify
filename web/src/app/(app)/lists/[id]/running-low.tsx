"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { type NotNeeded, type Usual, loadNotNeeded, runningLow, saveNotNeeded } from "@/lib/running-low";
import { dayMonth } from "@/lib/shop-day";

/**
 * Things usually bought that will have run out by the shopping day, one tap from the list. Kept to
 * one line until it's opened, and not there at all when there's nothing to suggest.
 */
export function RunningLow({ usuals, day, onList, onAdd }: {
  usuals: Usual[];
  /** the day of the trip, yyyy-mm-dd */
  day: string;
  /** keys of the items on the list already */
  onList: Set<string>;
  onAdd: (u: Usual) => void;
}) {
  const [notNeeded, setNotNeeded] = useState<NotNeeded>({});
  // read after hydration: localStorage doesn't exist on the server
  useEffect(() => { queueMicrotask(() => setNotNeeded(loadNotNeeded())); }, []);
  const low = runningLow(usuals, day, (u) => onList.has(u.key) || notNeeded[u.key] === u.last);
  if (!low.length) return null;

  function change(next: NotNeeded) {
    setNotNeeded(next);
    saveNotNeeded(next);
  }
  function hide(u: Usual) {
    change({ ...loadNotNeeded(), [u.key]: u.last });
    toast(`${u.name} won't be suggested until you buy it again`, { action: { label: "Undo", onClick: () => {
      const back = loadNotNeeded();
      delete back[u.key];
      change(back);
    } } });
  }

  const names = low.length <= 2 ? low.map((u) => u.name).join(" and ") : `${low[0].name}, ${low[1].name} and ${low.length - 2} more`;
  return (
    <Collapsible asChild>
      <section aria-label="Running low?" className="bg-muted/50 mb-4 rounded-xl border text-sm">
        <CollapsibleTrigger className="group flex w-full items-center gap-3 px-4 py-2.5 text-left">
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Running low?</span>
            <span className="text-muted-foreground block truncate text-xs">{names}</span>
          </span>
          <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="divide-y border-t">
            {low.map((u) => (
              <li key={u.key} className="flex items-center gap-1 py-2 pr-2.5 pl-4">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base">{u.name}</span>
                  <span className="text-muted-foreground block text-xs">
                    Bought {dayMonth(u.last)}, lasts about {u.lasts} day{u.lasts === 1 ? "" : "s"}
                  </span>
                </span>
                <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`${u.name} isn't needed`} onClick={() => hide(u)}><X /></Button>
                <Button variant="outline" size="icon" className="bg-background" aria-label={`Add ${u.name}`} onClick={() => onAdd(u)}><Plus /></Button>
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}
