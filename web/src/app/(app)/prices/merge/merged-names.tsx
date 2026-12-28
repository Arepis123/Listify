"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import type { Merge } from "@/lib/item-names";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { separateItem } from "../../../actions";

/** Names merged so far, each with a way back. */
export function MergedNames({ merges }: { merges: Merge[] }) {
  const router = useRouter();
  const [separating, startSeparating] = useTransition();
  const [asking, setAsking] = useState<Merge | null>(null);

  function separate(m: Merge) {
    startSeparating(async () => {
      let res: Awaited<ReturnType<typeof separateItem>>;
      try {
        res = await separateItem(m.from_key);
      } catch {
        res = { error: "Check your connection and try again." };
      }
      if ("error" in res) { toast.error(`Couldn't separate them. ${res.error}`); return; }
      toast.success(`${m.from_name} is separate again`);
      router.refresh();
    });
  }

  return (
    <Collapsible className="group/merged bg-card overflow-hidden rounded-xl border">
      <CollapsibleTrigger className="active:bg-muted flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left">
        <span className="min-w-0 flex-1 font-medium">Merged names</span>
        <span className="text-muted-foreground text-sm tabular-nums">{merges.length}</span>
        <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-data-[state=open]/merged:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="divide-y border-t">
          {merges.map((m) => (
            <li key={m.from_key} className="flex items-center gap-3 py-2 pr-2.5 pl-4">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{m.from_name}</span>
                <span className="text-muted-foreground block truncate text-xs">Now {m.to_name}</span>
              </span>
              <Button variant="outline" size="sm" className="shrink-0" disabled={separating} onClick={() => setAsking(m)}
                aria-label={`Separate ${m.from_name} from ${m.to_name}`}>
                Separate
              </Button>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
      <ConfirmDialog open={!!asking} onOpenChange={(o) => { if (!o) setAsking(null); }} destructive={false} action="Separate"
        title={`Separate ${asking?.from_name ?? ""}?`}
        description={`What was saved as ${asking?.from_name ?? ""} goes back to that name, for everyone in the household.`}
        onConfirm={() => { if (asking) separate(asking); }} />
    </Collapsible>
  );
}
