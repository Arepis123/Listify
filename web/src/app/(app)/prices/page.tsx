import { ChevronDown, Search, Tag } from "lucide-react";
import { requireHousehold } from "@/lib/household";
import { money, shortDate } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

interface Row {
  id: string;
  item_name: string;
  raw_name: string;
  quantity: number;
  unit_price: number | null;
  line_total: number;
  store_name: string | null;
  purchased_at: string | null;
}

interface Summary {
  name: string;
  last: Row;
  min: number;
  max: number;
  count: number;
  history: Row[];
}

export default async function PricesPage(props: PageProps<"/prices">) {
  const { q } = (await props.searchParams) as { q?: string };
  const query = (q ?? "").trim();
  const { supabase, household } = await requireHousehold();

  let req = supabase
    .from("price_history")
    .select("id, item_name, raw_name, quantity, unit_price, line_total, store_name, purchased_at")
    .eq("household_id", household.id)
    .order("purchased_at", { ascending: false })
    .limit(500);
  if (query) {
    const like = `%${query.replace(/[%_,()]/g, " ")}%`;
    req = req.or(`item_name.ilike.${like},raw_name.ilike.${like}`);
  }
  const { data } = await req;

  const groups = new Map<string, Summary>();
  for (const r of (data ?? []) as Row[]) {
    const key = r.item_name.trim().toLowerCase();
    const price = Number(r.unit_price ?? r.line_total);
    const g = groups.get(key);
    if (!g) groups.set(key, { name: r.item_name, last: r, min: price, max: price, count: 1, history: [r] });
    else {
      g.min = Math.min(g.min, price);
      g.max = Math.max(g.max, price);
      g.count++;
      if (g.history.length < 6) g.history.push(r);
    }
  }
  const summaries = [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return (
    <main className="px-4 pt-6">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Price history</h1>
      <form className="relative mb-5">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input name="q" defaultValue={query} placeholder="Search item, e.g. milk" type="search" className="pl-9" />
      </form>

      {summaries.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Tag /></EmptyMedia>
            <EmptyTitle>{query ? "No matches" : "No prices yet"}</EmptyTitle>
            <EmptyDescription>
              {query ? `Nothing bought matching “${query}”.` : "Prices appear here once you confirm your first receipt."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="overflow-hidden rounded-xl border bg-card divide-y">
          {summaries.map((s) => (
            <li key={s.name}>
              <Collapsible className="group/price">
                <CollapsibleTrigger className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-muted">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{s.name}</p>
                    <p className="text-muted-foreground text-sm">
                      {s.count}× bought{s.count > 1 && s.min !== s.max ? ` · ${money(s.min)}–${money(s.max)}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{money(s.last.unit_price ?? s.last.line_total)}</p>
                    <p className="text-muted-foreground text-xs">{shortDate(s.last.purchased_at)}</p>
                  </div>
                  <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-data-[state=open]/price:rotate-180" />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="bg-muted/40 border-t px-4 py-1 text-sm">
                    {s.history.map((h) => (
                      <li key={h.id} className="flex justify-between gap-3 py-1.5">
                        <span className="text-muted-foreground truncate">
                          {shortDate(h.purchased_at)}{h.store_name ? ` · ${h.store_name}` : ""}
                        </span>
                        <span className="tabular-nums">{money(h.unit_price ?? h.line_total)}</span>
                      </li>
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
