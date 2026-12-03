"use client";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Which store a list is for: one tap on a store used before, or type another. Tapping the
 * chosen one again clears it (no store).
 */
export function StorePicker({ value, onChange, stores, id = "store" }: {
  value: string;
  onChange: (v: string) => void;
  /** stores used before, most used first */
  stores: string[];
  id?: string;
}) {
  const chosen = value.trim().toLowerCase();
  const typed = chosen !== "" && !stores.some((s) => s.toLowerCase() === chosen);
  return (
    <div className="space-y-2">
      {stores.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Stores you've used">
          {stores.map((s) => {
            const on = s.toLowerCase() === chosen;
            return (
              <button key={s} type="button" aria-pressed={on} onClick={() => onChange(on ? "" : s)}
                className={cn("h-8 rounded-full border px-3 text-sm transition-colors",
                  on ? "bg-primary text-primary-foreground border-primary" : "bg-background active:bg-muted")}>
                {s}
              </button>
            );
          })}
        </div>
      )}
      <Input id={id} value={typed ? value : ""} onChange={(e) => onChange(e.target.value)} maxLength={40}
        placeholder={stores.length ? "Or type another store" : "e.g. Lotus's, AEON, Mydin"} autoComplete="off" />
    </div>
  );
}
