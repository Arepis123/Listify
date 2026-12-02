import Link from "next/link";
import { ChartColumn, ChevronDown, ChevronLeft, ChevronRight, Receipt as ReceiptIcon } from "lucide-react";
import { requireHousehold } from "@/lib/household";
import { money, shortDate } from "@/lib/format";
import { UNCATEGORISED } from "@/lib/categories";
import {
  ADJUSTMENT, type Group, type SpendReceipt, addMonths, isMonth, localDate, monthLabel, monthlyTotals, summariseMonth,
} from "@/lib/spending";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

const TREND_MONTHS = 6;

export default async function SpendingPage(props: PageProps<"/spending">) {
  const { m } = (await props.searchParams) as { m?: string };
  const thisMonth = localDate(new Date().toISOString()).slice(0, 7);
  const month = isMonth(m) && m <= thisMonth ? m : thisMonth;
  const from = addMonths(month, -(TREND_MONTHS - 1));
  const { supabase, household } = await requireHousehold();

  const [{ data: rows }, { data: cats }] = await Promise.all([
    supabase
      .from("receipts")
      .select(`id, list_id, total, store_name, purchased_at, confirmed_at, lists(title, store_name),
        receipt_lines(item_name, raw_name, line_total, is_discount, excluded, list_items(category_id))`)
      .eq("household_id", household.id)
      .eq("status", "confirmed")
      // purchase date, or (when OCR found none) the day it was confirmed, in Malaysian time
      .or(`purchased_at.gte.${from}-01,and(purchased_at.is.null,confirmed_at.gte.${from}-01T00:00:00+08:00)`)
      .limit(500),
    supabase.from("categories").select("id, name").eq("household_id", household.id),
  ]);
  const receipts = (rows ?? []) as unknown as SpendReceipt[];
  const categoryNames = new Map((cats ?? []).map((c) => [c.id as string, c.name as string]));

  const totals = monthlyTotals(receipts);
  const summary = summariseMonth(receipts, month, categoryNames, UNCATEGORISED.name);
  const trend = Array.from({ length: TREND_MONTHS }, (_, i) => {
    const key = addMonths(from, i);
    return { month: key, total: totals.get(key) ?? 0 };
  });
  const prev = totals.get(addMonths(month, -1)) ?? 0;
  const withData = trend.filter((t) => t.total > 0);
  const average = withData.length > 1 ? withData.reduce((s, t) => s + t.total, 0) / withData.length : null;
  const diff = summary.total - prev;

  return (
    <main className="px-4 pt-6">
      <header className="mb-4 flex items-center gap-1">
        <h1 className="flex-1 text-2xl font-semibold tracking-tight">Spending</h1>
        <Link href={`/spending?m=${addMonths(month, -1)}`} aria-label="Previous month"
          className={buttonVariants({ variant: "ghost", size: "icon" })}>
          <ChevronLeft className="size-5" />
        </Link>
        <span className="min-w-28 text-center text-sm font-medium">{monthLabel(month)}</span>
        {month < thisMonth ? (
          <Link href={`/spending?m=${addMonths(month, 1)}`} aria-label="Next month"
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-mr-2")}>
            <ChevronRight className="size-5" />
          </Link>
        ) : (
          <span aria-hidden className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "text-muted-foreground/40 -mr-2 pointer-events-none")}>
            <ChevronRight className="size-5" />
          </span>
        )}
      </header>

      <section className="bg-card mb-5 rounded-xl border p-4">
        <p className="text-muted-foreground text-sm">Spent in {monthLabel(month)}</p>
        <p className="mt-0.5 text-3xl font-semibold tracking-tight tabular-nums">{money(summary.total)}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          {summary.receipts.length} receipt{summary.receipts.length === 1 ? "" : "s"}
          {prev > 0 && Math.abs(diff) >= 0.01 && (
            <> · {money(Math.abs(diff))} {diff > 0 ? "more" : "less"} than {monthLabel(addMonths(month, -1), "short")}</>
          )}
        </p>
        {withData.length > 0 && <TrendChart trend={trend} selected={month} average={average} />}
      </section>

      {summary.receipts.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon"><ChartColumn /></EmptyMedia>
            <EmptyTitle>No receipts in {monthLabel(month)}</EmptyTitle>
            <EmptyDescription>Spending shows up here once you scan and confirm a receipt.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="space-y-6">
          <Breakdown title="By category" groups={summary.categories} expandable />
          {summary.stores.length > 1 && <Breakdown title="By store" groups={summary.stores} />}

          <section aria-label="Receipts">
            <h2 className="text-muted-foreground mb-1.5 px-1 text-xs font-medium uppercase tracking-wider">Receipts</h2>
            <ul className="bg-card divide-y overflow-hidden rounded-xl border">
              {summary.receipts.map((r) => {
                const body = (
                  <>
                    <ReceiptIcon className="text-muted-foreground size-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{r.store}</p>
                      <p className="text-muted-foreground truncate text-sm">
                        {shortDate(r.date)}{r.lists?.title ? ` · ${r.lists.title}` : ""}
                      </p>
                    </div>
                    <span className="font-medium tabular-nums">{money(r.amount)}</span>
                  </>
                );
                return (
                  <li key={r.id}>
                    {r.list_id ? (
                      <Link href={`/lists/${r.list_id}/receipt`} prefetch={false} className="active:bg-muted flex items-center gap-3 px-4 py-3">
                        {body}
                        <ChevronRight className="text-muted-foreground -mr-1 size-4 shrink-0" />
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3 px-4 py-3">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </main>
  );
}

/** Monthly totals as columns; each column links to its month. One series, so one colour. */
function TrendChart({ trend, selected, average }: {
  trend: { month: string; total: number }[]; selected: string; average: number | null;
}) {
  const max = Math.max(...trend.map((t) => t.total), average ?? 0, 1);
  return (
    <figure className="mt-4" aria-label="Spending per month">
      {/* top padding leaves room for the selected bar's label */}
      <div className="border-b pt-6">
        <div className="relative flex h-24 items-end gap-2">
          {trend.map((t) => {
            const on = t.month === selected;
            const label = `${monthLabel(t.month)}: ${money(t.total)}`;
            return (
              // the whole column is the tap target, not just the bar
              // prefetch off: six months of links would each cost a server call in the background
              <Link key={t.month} href={`/spending?m=${t.month}`} prefetch={false} aria-label={label} aria-current={on ? "date" : undefined}
                className="group relative flex h-full flex-1 items-end justify-center">
                <span
                  className={cn("relative w-full max-w-9 rounded-t-[4px] transition-colors",
                    on ? "bg-primary" : "bg-primary/25 group-hover:bg-primary/40")}
                  style={{ height: t.total > 0 ? `max(2px, ${(t.total / max) * 100}%)` : 0 }}>
                  {on && t.total > 0 && (
                    <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-xs font-medium tabular-nums">
                      {money(t.total)}
                    </span>
                  )}
                </span>
                {/* hover / keyboard tooltip for the months without a label */}
                {!on && (
                  <span role="tooltip" className="bg-popover text-popover-foreground pointer-events-none absolute top-0 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border px-2 py-1 text-xs shadow-sm group-hover:block group-focus-visible:block">
                    {label}
                  </span>
                )}
              </Link>
            );
          })}
          {average !== null && (
            <div aria-hidden className="border-muted-foreground/60 pointer-events-none absolute inset-x-0 border-t border-dashed"
              style={{ bottom: `${(average / max) * 100}%` }} />
          )}
        </div>
      </div>
      <div className="mt-1.5 flex gap-2">
        {trend.map((t) => (
          <span key={t.month} className={cn("flex-1 text-center text-xs",
            t.month === selected ? "text-foreground font-medium" : "text-muted-foreground")}>
            {monthLabel(t.month, "short")}
          </span>
        ))}
      </div>
      {average !== null && (
        <figcaption className="text-muted-foreground mt-2 flex items-center gap-1.5 text-xs">
          <span aria-hidden className="border-muted-foreground/50 w-4 border-t border-dashed" />
          Average {money(average)} a month
        </figcaption>
      )}
    </figure>
  );
}

/** Ranked amounts with a thin bar each; the adjustment row (discounts etc.) has no bar. */
function Breakdown({ title, groups, expandable }: { title: string; groups: Group[]; expandable?: boolean }) {
  const max = Math.max(...groups.filter((g) => g.key !== ADJUSTMENT).map((g) => g.amount), 1);
  return (
    <section aria-label={title}>
      <h2 className="text-muted-foreground mb-1.5 px-1 text-xs font-medium uppercase tracking-wider">{title}</h2>
      <ul className="bg-card divide-y overflow-hidden rounded-xl border">
        {groups.map((g) => {
          const adjustment = g.key === ADJUSTMENT;
          const row = (
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className={cn("truncate", adjustment ? "text-muted-foreground" : "font-medium")}>{g.name}</span>
                <span className={cn("tabular-nums", adjustment ? "text-muted-foreground" : "font-medium")}>
                  {adjustment && g.amount > 0 ? "+" : ""}{money(g.amount)}
                </span>
              </div>
              {!adjustment && (
                <div className="bg-muted mt-2 h-1.5 overflow-hidden rounded-full">
                  <div className="bg-primary h-full rounded-full" style={{ width: `${Math.max(2, (g.amount / max) * 100)}%` }} />
                </div>
              )}
            </div>
          );
          if (!expandable || adjustment || !g.items.length) {
            return <li key={g.key} className="flex items-center gap-3 px-4 py-3">{row}</li>;
          }
          return (
            <li key={g.key}>
              <Collapsible className="group/cat">
                <CollapsibleTrigger className="active:bg-muted flex w-full items-center gap-3 px-4 py-3 text-left">
                  {row}
                  <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-data-[state=open]/cat:rotate-180" />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="bg-muted/40 border-t px-4 py-1 text-sm">
                    {g.items.map((i) => (
                      <li key={i.name} className="flex justify-between gap-3 py-1.5">
                        <span className="text-muted-foreground truncate">{i.name}{i.count > 1 ? ` ×${i.count}` : ""}</span>
                        <span className="tabular-nums">{money(i.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
