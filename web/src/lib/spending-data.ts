import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type BudgetRow, budgetFor, budgetLeft } from "@/lib/budget";
import type { PastItem } from "@/lib/estimate";
import { type Expense, type SpendReceipt, fromExpense, localDate, monthlyTotals } from "@/lib/spending";

/** Everything the household spent from the start of a month (yyyy-mm) on, with or without a receipt. */
export async function loadSpending(supabase: SupabaseClient, householdId: string, from: string): Promise<SpendReceipt[]> {
  const [{ data: receipts }, { data: expenses }] = await Promise.all([
    supabase
      .from("receipts")
      .select(`id, list_id, total, store_name, purchased_at, confirmed_at, lists(title, store_name),
        receipt_lines(item_name, raw_name, line_total, is_discount, excluded, list_items(category_id))`)
      .eq("household_id", householdId)
      .eq("status", "confirmed")
      // purchase date, or (when OCR found none) the day it was confirmed, in Malaysian time
      .or(`purchased_at.gte.${from}-01,and(purchased_at.is.null,confirmed_at.gte.${from}-01T00:00:00+08:00)`)
      .limit(500),
    supabase.from("expenses").select("id, amount, place, spent_on, category_id")
      .eq("household_id", householdId).gte("spent_on", `${from}-01`).limit(500),
  ]);
  return [...(receipts ?? []) as unknown as SpendReceipt[], ...((expenses ?? []) as Expense[]).map(fromExpense)];
}

/** What the household spent in one month (yyyy-mm), counted like the Spending page. */
export async function loadMonthSpent(supabase: SupabaseClient, householdId: string, month: string): Promise<number> {
  return monthlyTotals(await loadSpending(supabase, householdId, month)).get(month) ?? 0;
}

/** Every budget the household has set (one row per change): pass to budgetFor() with a month. */
export async function loadBudgets(supabase: SupabaseClient, householdId: string): Promise<BudgetRow[]> {
  const { data } = await supabase.from("budgets").select("month, amount").eq("household_id", householdId);
  return (data ?? []) as BudgetRow[];
}

/** What's left of this month's budget (negative when over), or null without a budget. */
export async function loadBudgetLeft(supabase: SupabaseClient, householdId: string): Promise<{ month: string; left: number } | null> {
  const month = localDate(new Date().toISOString()).slice(0, 7);
  const budget = budgetFor(await loadBudgets(supabase, householdId), month);
  return budget === null ? null : { month, left: budgetLeft(await loadMonthSpent(supabase, householdId, month), budget) };
}

/** Items from past trips with what they cost, newest first: for estimating a list (estimate.ts). */
export async function loadPastItems(supabase: SupabaseClient, householdId: string): Promise<PastItem[]> {
  const { data } = await supabase.from("list_items").select("name, quantity, unit, line_total, lists(store_name)")
    .eq("household_id", householdId).gt("line_total", 0)
    .order("checked_at", { ascending: false, nullsFirst: false }).limit(1000);
  return (data ?? []).map(({ lists, ...i }) => ({
    ...i, store: (lists as unknown as { store_name: string | null } | null)?.store_name ?? null,
  })) as PastItem[];
}
