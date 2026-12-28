import Link from "next/link";
import { ChevronDown, Merge, Search, Tag } from "lucide-react";
import { requireHousehold } from "@/lib/household";
import { money, shortDate } from "@/lib/format";
import { type PriceRow, type PriceSummary, rowPrice, summarisePrices } from "@/lib/prices";
import { formatWeight } from "@/lib/weight";
import { itemKey } from "@/lib/item-names";
import { loadMerges } from "@/lib/known-names";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export default async function PricesPage(props: PageProps<"/prices">) {
  const { q } = (await props.searchParams) as { q?: string };
  const query = (q ?? "").trim();
  const { supabase, household } = await requireHousehold();

  let req = supabase
    .from("price_history")
    .select("id, item_name, raw_name, quantity, unit_price, line_total, store_name, purchased_at, unit")
    .eq("household_id", household.id)
    .order("purchased_at", { ascending: false })
    .limit(500);
  if (query) {
    // singular words, so "apples" also finds "Apple" (and the other way round)
    // ("berry"/"berries": the y is left off so both match)
    const stem = (itemKey(query) || query).split(" ").map((w) => (w.length > 4 ? w.replace(/y$/, "") : w)).join(" ");
    const pattern = (t: string) => t.replace(/[%_,()"\\*]/g, " ").trim().replace(/\s+/g, "%");
    const like = `%${pattern(stem)}%`;
    // a name that was merged into another finds that item
    const wanted = pattern(stem).toLowerCase().split("%");
    const merged = (await loadMerges(supabase, household.id))
      .filter((m) => wanted.every((w) => m.from_name.toLowerCase().includes(w)))
      .map((m) => `item_name.ilike.${pattern(m.to_name)}`);
    req = req.or([`item_name.ilike.${like}`, `raw_name.ilike.${like}`, ...new Set(merged)].join(","));
  }
  const { data } = await req;

  const summaries = summarisePrices((data ?? []) as PriceRow[]);

  return (
    <main className="px-4 pt-6">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Price history</h1>
        {(summaries.length > 0 || query) && (
          <Link href="/prices/merge" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}>
            <Merge /> Merge items
          </Link>
        )}
      </header>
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
                      {s.count}× bought
                      {s.min !== s.max && (
                        <> · <span className="whitespace-nowrap">{money(s.min)}–{money(s.max)}{s.weighed ? "/kg" : ""}</span></>
                      )}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">
                      {money(s.lastPrice)}{s.weighed && <span className="text-muted-foreground text-xs font-normal">/kg</span>}
                    </p>
                    <p className="text-muted-foreground text-xs">{shortDate(s.last.purchased_at)}</p>
                  </div>
                  <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-data-[state=open]/price:rotate-180" />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="bg-muted/40 border-t px-4 py-1 text-sm">
                    {s.history.map((h) => <HistoryRow key={h.id} row={h} weighed={s.weighed} />)}
                  </ul>
                  <Link href={`/prices/merge?item=${encodeURIComponent(s.name)}`}
                    className="bg-muted/40 active:bg-muted flex min-h-11 items-center gap-2 border-t px-4 text-sm font-medium">
                    <Merge className="text-muted-foreground size-4 shrink-0" /> Merge with another item
                  </Link>
                </CollapsibleContent>
              </Collapsible>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

/**
 * One purchase. Shows what the receipt said when it's not just the item's name (which brand /
 * size this price was for), and for items sold by weight: how much, and the price per kg.
 */
function HistoryRow({ row, weighed }: { row: PriceRow; weighed: PriceSummary["weighed"] }) {
  const where = `${shortDate(row.purchased_at)}${row.store_name ? ` · ${row.store_name}` : ""}`;
  const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
  const receiptText = row.raw_name && plain(row.raw_name) !== plain(row.item_name) ? row.raw_name : null;
  const kg = weighed && row.unit === "kg";
  return (
    <li className="flex justify-between gap-3 py-1.5">
      <span className="min-w-0">
        <span className="text-muted-foreground block truncate">{where}</span>
        {receiptText && <span className="text-muted-foreground/80 block truncate font-mono text-[11px]">{receiptText}</span>}
        {weighed && (
          <span className="text-muted-foreground/80 block text-xs tabular-nums">
            {kg ? `${formatWeight(row.quantity)} for ${money(row.line_total)}` : "Weight not recorded"}
          </span>
        )}
      </span>
      <span className="shrink-0 tabular-nums">
        {kg ? <>{money(rowPrice(row))}<span className="text-muted-foreground text-xs">/kg</span></>
          : money(weighed ? row.line_total : rowPrice(row))}
      </span>
    </li>
  );
}
