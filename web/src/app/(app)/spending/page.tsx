import Link from "next/link";
import { AlertTriangle, ChartColumn, ChevronDown, ChevronLeft, ChevronRight, HandCoins, Plus, Receipt as ReceiptIcon } from "lucide-react";
import { requireHousehold } from "@/lib/household";
import { money, moneyShort, shortDate } from "@/lib/format";
import { UNCATEGORISED } from "@/lib/categories";
import { ADJUSTMENT, type Group, addMonths, isMonth, localDate, monthLabel, monthlyTotals, receiptRows, summariseMonth } from "@/lib/spending";
import { loadBudgets, loadSpending } from "@/lib/spending-data";
import { budgetFor, budgetLeft, budgetState, daysLeftText, usualSpend } from "@/lib/budget";
import { hasSeenMonth, noteMonth } from "@/lib/month-note";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { BudgetDialog } from "./budget-dialog";
import { ExpenseDialog } from "./expense-dialog";
import { MonthSeen } from "../month-note";
import { OpenHousehold } from "./open-household";

const TREND_MONTHS = 6;
/** height of the chart's plot (h-24) and of the selected month's amount above its bar */
const PLOT_PX = 96;
const LABEL_PX = 24;

export default async function SpendingPage(props: PageProps<"/spending">) {
  /** h: the household a notification is about */
  const { m, h } = (await props.searchParams) as { m?: string; h?: string };
  const today = localDate(new Date().toISOString());
  const thisMonth = today.slice(0, 7);
  const month = isMonth(m) && m <= thisMonth ? m : thisMonth;
  const from = addMonths(month, -(TREND_MONTHS - 1));
  const { supabase, household, households } = await requireHousehold();
  const other = h !== household.id && households.find((x) => x.id === h);
  if (other) return <OpenHousehold id={other.id} name={other.name} next={`/spending?m=${month}`} />;

  const [receipts, budgets, { data: cats }, { data: auth }] = await Promise.all([
    loadSpending(supabase, household.id, from),
    loadBudgets(supabase, household.id),
    supabase.from("categories").select("id, name").eq("household_id", household.id).order("position").order("created_at"),
    supabase.auth.getClaims(),
  ]);
  const categories = (cats ?? []) as { id: string; name: string }[];
  const categoryNames = new Map(categories.map((c) => [c.id, c.name]));

  const totals = monthlyTotals(receipts);
  const summary = summariseMonth(receipts, month, categoryNames, UNCATEGORISED.name);
  const trend = Array.from({ length: TREND_MONTHS }, (_, i) => {
    const key = addMonths(from, i);
    return { month: key, total: totals.get(key) ?? 0, budget: budgetFor(budgets, key) };
  });
  const prev = totals.get(addMonths(month, -1)) ?? 0;
  const withData = trend.filter((t) => t.total > 0);
  const average = withData.length > 1 ? withData.reduce((s, t) => s + t.total, 0) / withData.length : null;
  const diff = summary.total - prev;
  const manual = summary.receipts.filter((r) => r.manual).length;
  const scanned = summary.receipts.length - manual;
  const budget = budgetFor(budgets, month);
  // only from this month on: a past month keeps the budget it had
  const budgetDialog = month === thisMonth && (
    <BudgetDialog budget={budget} usual={usualSpend(totals, thisMonth)} month={monthLabel(thisMonth)} />
  );

  return (
    <main className="px-4 pt-6">
      {month === noteMonth(today) && summary.total > 0 && !hasSeenMonth(auth?.claims?.user_metadata, month, household.id)
        && <MonthSeen householdId={household.id} month={month} />}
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
          {scanned} receipt{scanned === 1 ? "" : "s"}{manual > 0 && ` + ${manual} without`}
          {prev > 0 && Math.abs(diff) >= 0.01 && (
            <> · {money(Math.abs(diff))} {diff > 0 ? "more" : "less"} than {monthLabel(addMonths(month, -1), "short")}</>
          )}
        </p>
        {budget !== null
          ? <BudgetMeter spent={summary.total} budget={budget} note={month === thisMonth ? daysLeftText(today) : null} action={budgetDialog} />
          : budgetDialog}
        {withData.length > 0 && <TrendChart trend={trend} selected={month} average={average} />}
      </section>

      <ExpenseDialog categories={categories} today={today} month={month}>
        <Button variant="outline" className="mb-5 w-full"><Plus /> Add spending without a receipt</Button>
      </ExpenseDialog>

      {summary.receipts.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon"><ChartColumn /></EmptyMedia>
            <EmptyTitle>Nothing spent in {monthLabel(month)}</EmptyTitle>
            <EmptyDescription>Spending shows up here once you confirm a receipt, or add an amount without one.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="space-y-6">
          <Breakdown title="By category" groups={summary.categories} expandable />
          {summary.stores.length > 1 && <Breakdown title="By store" groups={summary.stores} />}

          <section aria-label={manual ? "Receipts and other spending" : "Receipts"}>
            <h2 className="text-muted-foreground mb-1.5 px-1 text-xs font-medium uppercase tracking-wider">
              {manual ? "Receipts & other spending" : "Receipts"}
            </h2>
            <ul className="bg-card divide-y overflow-hidden rounded-xl border">
              {receiptRows(summary.receipts).map((r) => {
                const body = (
                  <>
                    {r.manual ? <HandCoins className="text-muted-foreground size-4 shrink-0" />
                      : <ReceiptIcon className="text-muted-foreground size-4 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{r.store}</p>
                      <p className="text-muted-foreground truncate text-sm">
                        {shortDate(r.date)}{r.manual ? " · No receipt" : ""}{r.count > 1 ? ` · ${r.count} receipts` : ""}{r.lists?.title ? ` · ${r.lists.title}` : ""}
                      </p>
                    </div>
                    <span className="font-medium tabular-nums">{money(r.amount)}</span>
                  </>
                );
                return (
                  <li key={r.id}>
                    {r.manual ? (
                      <ExpenseDialog categories={categories} today={today} month={month} expense={{
                        id: r.id, amount: r.amount, place: r.store, spent_on: r.date,
                        category_id: r.receipt_lines[0].list_items?.category_id ?? null,
                      }}>
                        <button type="button" className="active:bg-muted flex w-full items-center gap-3 px-4 py-3 text-left">
                          {body}
                          <ChevronRight className="text-muted-foreground -mr-1 size-4 shrink-0" />
                        </button>
                      </ExpenseDialog>
                    ) : r.list_id ? (
                      <Link href={`/lists/${r.list_id}/receipt?r=${r.id}`} prefetch={false} className="active:bg-muted flex items-center gap-3 px-4 py-3">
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

/** How the month is doing against its budget: a bar, and what's left (or how far over) in words. */
function BudgetMeter({ spent, budget, note, action }: {
  spent: number; budget: number;
  /** "3 days to go"; null for a past month */
  note: string | null;
  action: React.ReactNode;
}) {
  const state = budgetState(spent, budget);
  const left = budgetLeft(spent, budget);
  const used = Math.round((spent / budget) * 100);
  return (
    <div className="mt-4">
      <div role="meter" aria-label="Budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(used, 100)}
        aria-valuetext={`${used}% used`}
        className={cn("h-2 overflow-hidden rounded-full",
          state === "over" ? "bg-destructive/20" : state === "near" ? "bg-amber-500/25" : "bg-primary/15")}>
        <div className={cn("h-full rounded-full",
          state === "over" ? "bg-destructive" : state === "near" ? "bg-amber-500" : "bg-primary")}
          style={{ width: spent > 0 ? `${Math.min(100, Math.max(2, (spent / budget) * 100))}%` : 0 }} />
      </div>
      <div className="mt-2 flex items-center gap-2">
        {state !== "ok" && (
          <AlertTriangle aria-hidden className={cn("size-4 shrink-0",
            state === "over" ? "text-destructive" : "text-amber-600 dark:text-amber-400")} />
        )}
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold tabular-nums">{money(Math.abs(left))} {left < 0 ? "over" : "left"}</span>
          <span className="text-muted-foreground"> {left < 0 ? "the" : "of"} {moneyShort(budget)}{left < 0 ? " budget" : ""}</span>
          {note && <span className="text-muted-foreground block">{note}</span>}
        </p>
        {action}
      </div>
    </div>
  );
}

/**
 * Monthly totals as columns; each column links to its month. One series, so one colour, except
 * that months over their budget are red (they also cross the dashed budget line, and say so in
 * their label). The budget can differ per month, so each column draws its own piece of the line.
 */
function TrendChart({ trend, selected, average }: {
  trend: { month: string; total: number; budget: number | null }[]; selected: string; average: number | null;
}) {
  const max = Math.max(...trend.map((t) => Math.max(t.total, t.budget ?? 0)), average ?? 0, 1);
  const budgets = [...new Set(trend.map((t) => t.budget).filter((b) => b !== null))];
  return (
    <figure className="mt-4" aria-label="Spending per month">
      {/* top padding leaves room for the selected bar's label */}
      <div className="border-b pt-6">
        <div className="relative flex h-24 items-end gap-2">
          {trend.map((t) => {
            const on = t.month === selected;
            // budget line just above the bar: an amount there would read as the budget. It's left
            // out then (the page's headline has it)
            const toBudget = t.budget === null ? 0 : ((t.budget - t.total) / max) * PLOT_PX;
            const crowded = toBudget > 0 && toBudget < LABEL_PX;
            const over = t.budget !== null && budgetState(t.total, t.budget) === "over";
            const label = `${monthLabel(t.month)}: ${money(t.total)}${
              t.budget === null ? "" : over ? `, over the ${moneyShort(t.budget)} budget` : ` of ${moneyShort(t.budget)}`}`;
            return (
              // the whole column is the tap target, not just the bar
              // prefetch off: six months of links would each cost a server call in the background
              <Link key={t.month} href={`/spending?m=${t.month}`} prefetch={false} aria-label={label} aria-current={on ? "date" : undefined}
                className="group relative flex h-full flex-1 items-end justify-center">
                <span
                  className={cn("relative w-full max-w-9 rounded-t-[4px] transition-colors",
                    over ? (on ? "bg-destructive" : "bg-destructive/40 group-hover:bg-destructive/55")
                      : on ? "bg-primary" : "bg-primary/25 group-hover:bg-primary/40")}
                  style={{ height: t.total > 0 ? `max(2px, ${(t.total / max) * 100}%)` : 0 }}>
                  {on && t.total > 0 && !crowded && (
                    // its own background: it's wider than the bar and may reach the next month's line
                    <span className="bg-card absolute bottom-full left-1/2 z-[1] mb-1 -translate-x-1/2 whitespace-nowrap rounded-sm px-1 text-xs font-medium tabular-nums">
                      {money(t.total)}
                    </span>
                  )}
                </span>
                {t.budget !== null && (
                  // reaches half the gap to each side, so equal budgets join into one line
                  <span aria-hidden className="border-muted-foreground pointer-events-none absolute -inset-x-1 border-t-[1.5px] border-dashed"
                    style={{ bottom: `${(t.budget / max) * 100}%` }} />
                )}
                {/* hover / keyboard tooltip for the months without a label */}
                {!on && (
                  <span role="tooltip" className="bg-popover text-popover-foreground pointer-events-none absolute top-0 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border px-2 py-1 text-xs shadow-sm group-hover:block group-focus-visible:block">
                    {label}
                  </span>
                )}
              </Link>
            );
          })}
          {/* one dashed line at a time: the budget says more than the average */}
          {average !== null && !budgets.length && (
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
      {(average !== null || budgets.length > 0) && (
        <figcaption className="text-muted-foreground mt-2 flex items-center gap-1.5 text-xs">
          <span aria-hidden className={cn("w-4 border-t border-dashed", budgets.length ? "border-muted-foreground border-t-[1.5px]" : "border-muted-foreground/50")} />
          {budgets.length > 0 && <>Budget{budgets.length === 1 && ` ${moneyShort(budgets[0])}`}</>}
          {budgets.length > 0 && average !== null && " · "}
          {average !== null && <>Average {money(average)} a month</>}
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
