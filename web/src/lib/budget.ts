// Monthly budget: which one applies to a month, and how the month is doing against it. Months are
// calendar months in Malaysian time, like the rest of Spending (see spending.ts).

/** A budgets row: the amount from `month` (yyyy-mm-01) on; null = no budget from then on */
export interface BudgetRow {
  month: string;
  amount: number | string | null;
}

/** ok: under 80% used · near: 80% or more · over: more than the budget */
export type BudgetState = "ok" | "near" | "over";

const NEAR = 0.8;
const MAX = 1_000_000;
const round = (n: number) => Math.round(n * 100) / 100;

/** The budget for a month (yyyy-mm): the latest one set in or before it. */
export function budgetFor(rows: BudgetRow[], month: string): number | null {
  let best: BudgetRow | null = null;
  for (const r of rows) {
    if (r.month.slice(0, 7) <= month && (!best || r.month > best.month)) best = r;
  }
  return best?.amount != null ? Number(best.amount) : null;
}

export function budgetState(spent: number, budget: number): BudgetState {
  if (round(spent - budget) > 0) return "over";
  return round(spent) >= round(budget * NEAR) ? "near" : "ok";
}

/** What's left of the budget; negative when over. */
export function budgetLeft(spent: number, budget: number): number {
  return round(budget - spent);
}

/** The notification a month has earned: 80 (nearly used), 100 (used up or over) or none. */
export function alertLevel(spent: number, budget: number): 80 | 100 | null {
  if (round(spent) >= round(budget)) return 100;
  return budgetState(spent, budget) === "near" ? 80 : null;
}

/** Days after today (yyyy-mm-dd) until the month ends: 0 on the last day. */
export function daysLeft(today: string): number {
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate() - d;
}

/** "3 days to go", "1 day to go", "last day of the month" */
export function daysLeftText(today: string): string {
  const n = daysLeft(today);
  return n === 0 ? "last day of the month" : `${n} day${n === 1 ? "" : "s"} to go`;
}

/**
 * What the household usually spends a month, rounded up to the next RM 10: the average of the
 * finished months that have spending. The current month isn't finished, so it's left out.
 */
export function usualSpend(totals: Map<string, number>, thisMonth: string): number | null {
  const past = [...totals].filter(([m, t]) => m < thisMonth && t > 0).map(([, t]) => t);
  if (!past.length) return null;
  return Math.ceil(round(past.reduce((s, t) => s + t, 0) / past.length) / 10) * 10;
}

/** An amount as typed: "800", "1,200.50", "RM 800". Null when it isn't a usable amount. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(/^rm\s*/i, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = round(Number(t));
  return n > 0 && n <= MAX ? n : null;
}
