import Link from "next/link";
import { requireHousehold } from "@/lib/household";
import { money, shortDate } from "@/lib/format";
import type { List } from "@/lib/types";
import { createList } from "../actions";

type Row = List & { list_items: { checked: boolean; line_total: number | null }[] };

const STATUS: Record<List["status"], { label: string; cls: string }> = {
  planning: { label: "Planning", cls: "badge-ghost" },
  shopping: { label: "Shopping", cls: "badge-primary badge-soft" },
  done: { label: "Done", cls: "badge-ghost" },
};

export default async function HomePage() {
  const { supabase, household } = await requireHousehold();
  const { data } = await supabase
    .from("lists")
    .select("*, list_items(checked, line_total)")
    .eq("household_id", household.id)
    .order("created_at", { ascending: false })
    .limit(40);
  const lists = (data ?? []) as Row[];
  const active = lists.filter((l) => l.status !== "done");
  const past = lists.filter((l) => l.status === "done");

  return (
    <main className="px-4 pt-6">
      <header className="mb-5">
        <p className="text-base-content/60 text-sm">{household.name}</p>
        <h1 className="text-2xl font-semibold">Shopping lists</h1>
      </header>

      <form action={createList} className="mb-6 flex gap-2">
        <input name="title" placeholder="New list, e.g. Weekly groceries" className="input w-full" />
        <button className="btn btn-primary shrink-0">Create</button>
      </form>

      {active.length === 0 && past.length === 0 && (
        <div className="rounded-box border border-base-300 bg-base-100 text-base-content/60 p-6 text-center text-sm">
          No lists yet. Create one above and start adding what you need.
        </div>
      )}

      {active.length > 0 && (
        <section className="mb-8 space-y-2">
          {active.map((l) => <ListCard key={l.id} list={l} />)}
        </section>
      )}

      {past.length > 0 && (
        <section>
          <h2 className="text-base-content/60 mb-2 text-sm font-medium">Past trips</h2>
          <div className="space-y-2">{past.map((l) => <ListCard key={l.id} list={l} />)}</div>
        </section>
      )}
    </main>
  );
}

function ListCard({ list }: { list: Row }) {
  const total = list.list_items.length;
  const done = list.list_items.filter((i) => i.checked).length;
  const spent = list.list_items.reduce((s, i) => s + Number(i.line_total ?? 0), 0);
  const st = STATUS[list.status];
  return (
    <Link href={`/lists/${list.id}`} className="rounded-box border border-base-300 bg-base-100 flex items-center gap-3 p-4 transition active:scale-[0.99] active:bg-base-200">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{list.title}</span>
          <span className={`badge badge-sm shrink-0 ${st.cls}`}>{st.label}</span>
        </div>
        <p className="text-base-content/60 mt-0.5 text-sm">
          {list.status === "done"
            ? [shortDate(list.completed_at ?? list.created_at), list.store_name].filter(Boolean).join(" · ")
            : `${done}/${total} items`}
        </p>
      </div>
      {spent > 0 && <span className="font-medium tabular-nums">{money(spent)}</span>}
    </Link>
  );
}
