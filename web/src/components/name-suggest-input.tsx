"use client";

import { useId, useMemo, useState } from "react";
import { type Known, suggest } from "@/lib/item-names";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const NONE = new Set<string>();

/**
 * A name field that suggests names the household already uses while typing ("dia" -> Diapers),
 * so a receipt's abbreviations become the names used everywhere else. Tapping one fills it in.
 */
export function NameSuggestInput({ value, onChange, known, className, ...props }: {
  value: string;
  onChange: (v: string) => void;
  known: Known[];
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange">) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = useMemo(() => (open ? suggest(value, known, NONE) : []), [open, value, known]);
  const shown = suggestions.length > 0;

  function pick(name: string) {
    onChange(name);
    setOpen(false);
    setActive(-1);
  }

  return (
    <div className={cn("relative min-w-0", className)}>
      <Input {...props} value={value} autoComplete="off"
        role="combobox" aria-expanded={shown} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        // closing on blur waits a moment so a tap on a suggestion still lands
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!shown) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % suggestions.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? suggestions.length : a) - 1); }
          else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(suggestions[active].name); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {shown && (
        <ul id={listId} role="listbox" aria-label="Suggestions"
          className="bg-popover text-popover-foreground absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg border py-1 shadow-md">
          {suggestions.map((s, i) => (
            <li key={s.name} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button type="button" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(s.name)}
                className={cn("w-full truncate px-3 py-2.5 text-left text-sm active:bg-muted", i === active && "bg-muted")}>
                {s.name}
                {s.aka && <span className="text-muted-foreground"> ({s.aka})</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
