import Link from "next/link";
import { ChevronRight, ShoppingBasket } from "lucide-react";
import { requireHousehold } from "@/lib/household";
import { money, shortDate } from "@/lib/format";
import type { List } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { createList } from "../actions";

type Row = List & {
  list_items: { checked: boolean; line_total: number | null }[];
  receipts: { status: string }[];
};

const STATUS: Record<List["status"], { label: string; variant: "default" | "secondary" | "outline" }> = {
  planning: { label: "Planning", variant: "secondary" },
  shopping: { label: "Shopping", variant: "default" },
  done: { label: "Done", variant: "outline" },
};

export default async function HomePage() {
  const { supabase, household } = await requireHousehold();
  const { data } = await supabase
    .from("lists")
    .select("*, list_items(checked, line_total), receipts(status)")
    .eq("household_id", household.id)
    .order("created_at", { ascending: false })
    .limit(40);
  const lists = (data ?? []) as Row[];
  const active = lists.filter((l) => l.status !== "done");
  const past = lists.filter((l) => l.status === "done");

  return (
    <main className="px-4 pt-6">
      <header className="mb-5">
        <p className="text-muted-foreground text-sm">{household.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Shopping lists</h1>
      </header>

      <form action={createList} className="mb-6 flex gap-2">
        <Input name="title" placeholder="New list, e.g. Weekly groceries" />
        <Button className="shrink-0">Create</Button>
      </form>

      {lists.length === 0 && (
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

      {past.length > 0 && (
        <section>
          <h2 className="text-muted-foreground mb-2 px-1 text-sm font-medium">Past trips</h2>
          <div className="overflow-hidden rounded-xl border bg-card divide-y">
            {past.map((l) => <ListRow key={l.id} list={l} />)}
          </div>
        </section>
      )}
    </main>
  );
}

function ListRow({ list }: { list: Row }) {
  const total = list.list_items.length;
  const done = list.list_items.filter((i) => i.checked).length;
  const spent = list.list_items.reduce((s, i) => s + Number(i.line_total ?? 0), 0);
  const st = STATUS[list.status];
  return (
    <Link href={`/lists/${list.id}`} className="flex items-center gap-3 px-4 py-3.5 transition-colors active:bg-muted">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{list.title}</span>
          {list.status !== "done" && <Badge variant={st.variant} className="shrink-0">{st.label}</Badge>}
          {/* background receipt reading: show where it's at without opening the list */}
          {list.receipts.some((r) => r.status === "processing") && <Badge variant="outline" className="shrink-0">Reading receipt</Badge>}
          {list.receipts.some((r) => r.status === "review") && <Badge className="shrink-0">Receipt ready</Badge>}
        </div>
        <p className="text-muted-foreground mt-0.5 text-sm">
          {list.status === "done"
            ? [shortDate(list.completed_at ?? list.created_at), list.store_name].filter(Boolean).join(" · ")
            : `${done} of ${total} items`}
        </p>
      </div>
      {spent > 0 && <span className="font-medium tabular-nums">{money(spent)}</span>}
      <ChevronRight className="text-muted-foreground size-4 shrink-0" />
    </Link>
  );
}
