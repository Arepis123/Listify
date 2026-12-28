import { EXPORT_COLUMNS, type ExportJob, KEEP_DAYS } from "@/lib/export-period";
import { requireHousehold } from "@/lib/household";
import { localDate } from "@/lib/spending";
import { Subpage, SubpageHeader } from "../menu";
import { ExportPanel } from "./export-panel";

const SHEETS = [
  ["Spending", "Every receipt, and what you added without one."],
  ["Items bought", "Each item with its price, store and category."],
  ["Lists", "Every list with its items, amounts and notes."],
];

export default async function ExportPage() {
  const { supabase, household, households } = await requireHousehold();
  const oldest = (table: string, column: string) => supabase.from(table).select(column)
    .eq("household_id", household.id).not(column, "is", null).order(column).limit(1).maybeSingle();
  const [{ data: jobs }, ...first] = await Promise.all([
    supabase.from("exports").select(EXPORT_COLUMNS).order("created_at", { ascending: false }).limit(20),
    oldest("receipts", "purchased_at"), oldest("expenses", "spent_on"), oldest("lists", "created_at"),
  ]);
  const today = localDate(new Date().toISOString());
  const dates = first.flatMap(({ data }) => Object.values((data ?? {}) as Record<string, string>))
    .map((d) => (d.length > 10 ? localDate(d) : d)).filter((d) => d < today);

  return (
    <Subpage>
      <SubpageHeader title="Export"
        description={`${household.name} as an Excel file. It also opens in Numbers and Google Sheets.`} />
      <ExportPanel key={household.id} initial={(jobs ?? []) as ExportJob[]} householdId={household.id}
        households={Object.fromEntries(households.map((h) => [h.id, h.name]))}
        first={(dates.sort()[0] ?? today).slice(0, 7)} current={today.slice(0, 7)} />
      <section>
        <h2 className="text-muted-foreground mb-1.5 px-1 text-xs font-medium uppercase tracking-wider">In the file</h2>
        <dl className="bg-card divide-y rounded-xl border">
          {SHEETS.map(([name, what]) => (
            <div key={name} className="px-4 py-3">
              <dt className="font-medium">{name}</dt>
              <dd className="text-muted-foreground text-sm">{what}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground mt-2 px-1 text-xs">
          Receipt photos aren&apos;t included, and the file can&apos;t be loaded back into Listify. Files here are deleted
          after {KEEP_DAYS} days, so save the ones you want to keep.
        </p>
      </section>
    </Subpage>
  );
}
