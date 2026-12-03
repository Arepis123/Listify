"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";

/**
 * Search the household's lists by title. Results update a moment after typing stops; the search
 * lives in the address (/?q=…) so Back returns to it.
 */
export function ListSearch({ initial, autoFocus, hideClear }: {
  initial: string;
  autoFocus?: boolean;
  /** no clear button inside the field (the Lists header's close button clears instead) */
  hideClear?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // keep in step when the address changes (Back / Forward)
  const [prevInitial, setPrevInitial] = useState(initial);
  if (prevInitial !== initial) { setPrevInitial(initial); setValue(initial); }

  function go(q: string) {
    const t = q.trim();
    start(() => router.replace(t ? `/?q=${encodeURIComponent(t)}` : "/", { scroll: false }));
  }

  function onChange(q: string) {
    setValue(q);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => go(q), 300);
  }

  // closing the field: a search still waiting to be sent is dropped
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return (
    <form role="search" className="relative" onSubmit={(e) => { e.preventDefault(); if (timer.current) clearTimeout(timer.current); go(value); }}>
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <Input type="search" autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Search lists"
        aria-label="Search lists by name" enterKeyHint="search" autoComplete="off"
        className="pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden" />
      {pending ? (
        <Loader2 className="text-muted-foreground absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin" />
      ) : value && !hideClear && (
        <button type="button" aria-label="Clear search" onClick={() => { setValue(""); if (timer.current) clearTimeout(timer.current); go(""); }}
          className="text-muted-foreground hover:text-foreground absolute inset-y-0 right-0 flex w-9 items-center justify-center">
          <X className="size-4" />
        </button>
      )}
    </form>
  );
}
