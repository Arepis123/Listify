"use client";

import { useId, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { parseList } from "@/lib/entry";
import { type Known, splitAmount, suggest } from "@/lib/item-names";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * The Add field, with names the household already uses suggested while typing ("appl" ->
 * Apples), so the same item keeps the same name and its prices stay together. Tapping a
 * suggestion fills it in (an amount typed first is kept: "2 appl" -> "2 Apples"); Add as usual.
 */
export function AddItemField({ value, onChange, onAdd, onPasteList, placeholder, known, onListKeys, inputRef }: {
  value: string;
  onChange: (v: string) => void;
  onAdd: (raw: string) => void;
  /** several items were pasted into the field */
  onPasteList: (text: string) => void;
  placeholder: string;
  known: Known[];
  /** itemKey()s of what's on this list already */
  onListKeys: Set<string>;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1); // highlighted with the arrow keys (desktop)
  const suggestions = useMemo(() => suggest(value, known, onListKeys), [value, known, onListKeys]);
  const shown = open && suggestions.length > 0;

  function pick(name: string) {
    onChange(splitAmount(value).prefix + name);
    setActive(-1);
    inputRef.current?.focus();
  }

  return (
    <form className="relative mb-4" onSubmit={(e) => {
      e.preventDefault();
      if (shown && active >= 0) return pick(suggestions[active].name);
      setOpen(false);
      onAdd(value);
    }}>
      <div className="flex gap-2">
        <Input ref={inputRef} value={value} placeholder={placeholder} enterKeyHint="done" autoComplete="off"
          role="combobox" aria-expanded={shown} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
          onPaste={(e) => {
            // a one-line field would run the lines together: open them as a list instead
            const text = e.clipboardData.getData("text");
            const n = parseList(text).length;
            if (n < 2 || (n < 3 && !text.trim().includes("\n"))) return;
            e.preventDefault();
            e.currentTarget.blur();
            onPasteList(text);
          }}
          onFocus={() => setOpen(true)}
          // closing on blur is delayed a moment so a tap on a suggestion still lands
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!shown) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % suggestions.length); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? suggestions.length : a) - 1); }
            else if (e.key === "Escape") setOpen(false);
          }} />
        <Button className="shrink-0" disabled={!value.trim()}><Plus /> Add</Button>
      </div>

      {shown && (
        <ul id={listId} role="listbox" aria-label="Suggestions"
          className="bg-popover text-popover-foreground absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg border py-1 shadow-md">
          {suggestions.map((s, i) => (
            <li key={s.name} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button type="button" tabIndex={-1}
                // keep the keyboard up on the phone: don't let the tap take focus from the field
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(s.name)}
                className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm active:bg-muted",
                  i === active && "bg-muted")}>
                <span className="min-w-0 flex-1 truncate">
                  {s.name}
                  {s.aka && <span className="text-muted-foreground"> ({s.aka})</span>}
                </span>
                {s.onList && <span className="text-muted-foreground shrink-0 text-xs">On list</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
