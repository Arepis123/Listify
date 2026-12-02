import { ShoppingBasket } from "lucide-react";
import { requireHousehold } from "@/lib/household";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { createList } from "../actions";
import { activeLists, pastTrips } from "@/lib/lists";
import { ListRow } from "./list-row";
import { PastTrips } from "./past-trips";
import { HouseholdSwitcher } from "./household-switcher";

export default async function HomePage() {
  const { supabase, household, households } = await requireHousehold();
  // active lists in full; past trips in batches of 50 (more load while scrolling)
  const [active, past] = await Promise.all([activeLists(supabase, household.id), pastTrips(supabase, household.id)]);

  return (
    <main className="px-4 pt-6">
      <header className="mb-5">
        <HouseholdSwitcher households={households} activeId={household.id} />
        <h1 className="text-2xl font-semibold tracking-tight">Shopping lists</h1>
      </header>

      <form action={createList} className="mb-6 flex gap-2">
        <Input name="title" placeholder="New list, e.g. Weekly groceries" />
        <Button className="shrink-0">Create</Button>
      </form>

      {active.length === 0 && past.lists.length === 0 && (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon"><ShoppingBasket /></EmptyMedia>
            <EmptyTitle>No lists yet</EmptyTitle>
            <EmptyDescription>Create one above and start adding what you need.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {active.length > 0 && (
        <section className="mb-8 overflow-hidden rounded-xl border bg-card divide-y">
          {active.map((l) => <ListRow key={l.id} list={l} />)}
        </section>
      )}

      {past.lists.length > 0 && (
        // keyed so switching household (or a refreshed page) starts from the new first batch
        <PastTrips key={`${household.id}:${past.lists[0].id}:${past.lists.length}`}
          initial={past.lists} initialNext={past.next} />
      )}
    </main>
  );
}
