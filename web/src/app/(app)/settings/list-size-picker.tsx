"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LIST_SIZE_COOKIE, LIST_SIZE_STYLES, parseListSize, type ListSize } from "@/lib/list-size";
import { cn } from "@/lib/utils";

const OPTIONS: { value: ListSize; label: string }[] = [
  { value: "compact", label: "Compact" },
  { value: "default", label: "Default" },
  { value: "large", label: "Large" },
];

function save(v: ListSize) {
  document.cookie = `${LIST_SIZE_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
}

/** Shopping list size, with a live two-row preview of how it will look */
export function ListSizePicker({ initial }: { initial: ListSize }) {
  const [size, setSize] = useState(initial);
  const st = LIST_SIZE_STYLES[size];

  return (
    <div className="space-y-3">
      <ToggleGroup type="single" variant="outline" value={size} className="w-full"
        onValueChange={(v) => { if (!v) return; const next = parseListSize(v); setSize(next); save(next); }}>
        {OPTIONS.map((o) => (
          <ToggleGroupItem key={o.value} value={o.value} className="flex-1">{o.label}</ToggleGroupItem>
        ))}
      </ToggleGroup>
      <ul aria-hidden className="pointer-events-none divide-y rounded-xl border">
        {[["Full cream milk", true], ["Bread", false]].map(([name, checked]) => (
          <li key={String(name)} className={cn("flex items-center px-4", st.row)}>
            <Checkbox checked={Boolean(checked)} tabIndex={-1} className={st.check} />
            <span className={cn(st.text, checked && "text-muted-foreground line-through")}>{name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
