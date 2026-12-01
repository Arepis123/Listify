import { requireHousehold } from "@/lib/household";
import { money, shortDate } from "@/lib/format";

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
      <h1 className="mb-4 text-2xl font-semibold">Price history</h1>
      <form className="mb-5">
        <label className="input w-full">
          <svg viewBox="0 0 24 24" className="size-5 opacity-50" fill="none" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input name="q" defaultValue={query} placeholder="Search item, e.g. milk" type="search" className="grow" />
        </label>
      </form>

      {summaries.length === 0 ? (
        <div className="rounded-box border border-base-300 bg-base-100 text-base-content/60 p-6 text-center text-sm">
          {query ? `No purchases matching "${query}".` : "Prices appear here once you confirm your first receipt."}
        </div>
      ) : (
        <ul className="space-y-2">
          {summaries.map((s) => (
            <li key={s.name}>
              <details className="collapse collapse-arrow rounded-box border border-base-300 bg-base-100">
                <summary className="collapse-title flex items-center gap-3 pr-10">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{s.name}</p>
                    <p className="text-base-content/60 text-sm">
                      {s.count}× bought{s.count > 1 && s.min !== s.max ? ` · ${money(s.min)}–${money(s.max)}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{money(s.last.unit_price ?? s.last.line_total)}</p>
                    <p className="text-base-content/60 text-xs">{shortDate(s.last.purchased_at)}</p>
                  </div>
                </summary>
                <ul className="collapse-content border-t border-base-300 pt-2 text-sm">
                  {s.history.map((h) => (
                    <li key={h.id} className="flex justify-between gap-3 py-1.5">
                      <span className="text-base-content/60 truncate">
                        {shortDate(h.purchased_at)}{h.store_name ? ` · ${h.store_name}` : ""}
                      </span>
                      <span className="tabular-nums">{money(h.unit_price ?? h.line_total)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
