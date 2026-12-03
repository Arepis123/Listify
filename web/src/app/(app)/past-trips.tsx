"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { ListSummary } from "@/lib/lists";
import { Button } from "@/components/ui/button";
import { loadPastTrips } from "../actions";
import { ListRow } from "./list-row";

/**
 * Past trips, 50 at a time. The next batch starts loading while you're still ~10 trips from the
 * bottom, so with a normal scroll it's there before you reach the end.
 */
export function PastTrips({ initial, initialNext, search = "" }: {
  initial: ListSummary[]; initialNext: string | null;
  /** title search the trips are filtered by (more batches load with the same search) */
  search?: string;
}) {
  const [lists, setLists] = useState(initial);
  const [next, setNext] = useState(initialNext);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);

  async function loadMore() {
    if (!next || busy.current) return;
    busy.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const page = await loadPastTrips(next, search);
      setLists((cur) => {
        const seen = new Set(cur.map((l) => l.id));
        return [...cur, ...page.lists.filter((l) => !seen.has(l.id))];
      });
      setNext(page.next);
    } catch {
      setFailed(true); // e.g. no signal: offer a retry instead of looping
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  // start loading when the end of the list comes within ~10 rows of the screen
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !next || failed) return;
    const io = new IntersectionObserver((entries) => { if (entries[0].isIntersecting) loadMore(); },
      { rootMargin: "0px 0px 700px 0px" });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, failed]);

  return (
    <section>
      <h2 className="text-muted-foreground mb-2 px-1 text-sm font-medium">Past trips</h2>
      <div className="bg-card divide-y overflow-hidden rounded-xl border">
        {lists.map((l) => <ListRow key={l.id} list={l} />)}
        {loading && (
          <div role="status" className="text-muted-foreground flex items-center justify-center gap-2 py-4 text-sm">
            <Loader2 className="size-4 animate-spin" /> Loading more trips…
          </div>
        )}
      </div>
      {failed && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          <span className="text-muted-foreground">Couldn&apos;t load more trips.</span>
          <Button size="sm" variant="outline" onClick={loadMore}>Try again</Button>
        </div>
      )}
      <div ref={sentinel} aria-hidden className="h-px" />
    </section>
  );
}
