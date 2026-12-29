import Link from "next/link";
import { Search, ShoppingBasket } from "lucide-react";
import { requireHousehold } from "@/lib/household";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { activeLists, pastTrips } from "@/lib/lists";
import { ListRow } from "./list-row";
import { PastTrips } from "./past-trips";
import { ListsHeader } from "./lists-header";
import { loadKnownStores } from "@/lib/known-names";
import { GoneNotice } from "./gone-notice";
import { MonthNote } from "./month-note";
import { NewsNote } from "./news-note";
import { loadMonthNote } from "@/lib/spending-data";
import { unseenUpdate } from "@/lib/whats-new";
import { cn } from "@/lib/utils";

export default async function HomePage(props: PageProps<"/">) {
  const { q, gone } = (await props.searchParams) as { q?: string; gone?: string };
  const search = (q ?? "").trim().slice(0, 100);
  const { supabase, household, households } = await requireHousehold();
  // active lists in full; past trips in batches of 50 (more load while scrolling)
  const [active, past, stores, news, lastMonth] = await Promise.all([
    activeLists(supabase, household.id, search), pastTrips(supabase, household.id, null, search),
    loadKnownStores(supabase, household.id), search ? null : unseenUpdate(supabase),
    search ? null : loadMonthNote(supabase, household.id),
  ]);

  return (
    <main className="px-4 pt-6">
      {gone && <GoneNotice />}
      <ListsHeader households={households} activeId={household.id} search={search} stores={stores} />
      {lastMonth && <MonthNote key={household.id} householdId={household.id} {...lastMonth} />}
      {news && <NewsNote date={news.date} summary={news.summary} />}

      {search && active.length === 0 && past.lists.length === 0 && (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Search /></EmptyMedia>
            <EmptyTitle>No lists match “{search}”</EmptyTitle>
            <EmptyDescription>Search looks at list names only.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {!search && active.length === 0 && past.lists.length === 0 && (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon"><ShoppingBasket /></EmptyMedia>
            <EmptyTitle>No lists yet</EmptyTitle>
            <EmptyDescription>Tap + to start a list, or to scan a receipt from a trip without one.</EmptyDescription>
          </EmptyHeader>
          <Link href="/settings/guide" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>How Listify works</Link>
        </Empty>
      )}

      {active.length > 0 && (
        <section className="mb-8 overflow-hidden rounded-xl border bg-card divide-y">
          {active.map((l) => <ListRow key={l.id} list={l} />)}
        </section>
      )}

      {past.lists.length > 0 && (
        // keyed so switching household (or a refreshed page) starts from the new first batch
        <PastTrips key={`${household.id}:${search}:${past.lists[0].id}:${past.lists.length}`}
          initial={past.lists} initialNext={past.next} search={search} />
      )}
    </main>
  );
}
