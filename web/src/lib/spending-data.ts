import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type BudgetRow, budgetFor, budgetLeft } from "@/lib/budget";
import type { PastItem } from "@/lib/estimate";
import { hasSeenMonth, monthText, noteMonth } from "@/lib/month-note";
import { type Purchase, type Usual, shoppedOn, usuals } from "@/lib/running-low";
import { itemKey } from "@/lib/item-names";
import { type Expense, type SpendReceipt, addMonths, fromExpense, localDate, monthlyTotals } from "@/lib/spending";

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

/**
 * In the first week of a month: what the last one came to, for the note on the Lists page. Null
 * when nothing was spent, or the person signed in has seen it.
 */
export async function loadMonthNote(supabase: SupabaseClient, householdId: string):
  Promise<{ month: string; title: string; compared: string | null } | null> {
  const month = noteMonth(localDate(new Date().toISOString()));
  if (!month) return null;
  const { data } = await supabase.auth.getClaims();
  if (hasSeenMonth(data?.claims?.user_metadata, month, householdId)) return null;
  const before = addMonths(month, -1);
  const [spending, budgets, { data: { user } }] = await Promise.all([
    loadSpending(supabase, householdId, before), loadBudgets(supabase, householdId),
    supabase.auth.getUser(), // the sign-in token can be up to an hour behind: ask the account itself
  ]);
  const totals = monthlyTotals(spending);
  const spent = totals.get(month) ?? 0;
  if (!user || spent <= 0 || hasSeenMonth(user.user_metadata, month, householdId)) return null;
  return { month, ...monthText({ month, spent, budget: budgetFor(budgets, month), before: totals.get(before) ?? 0 }) };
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

/**
 * What the household buys again and again (running-low.ts), for a list being planned. Not what's
 * on another list that's still open: someone has thought of that already.
 */
export async function loadUsuals(supabase: SupabaseClient, householdId: string, listId: string): Promise<Usual[]> {
  const [{ data: bought }, { data: planned }] = await Promise.all([
    // a past trip that's being corrected still counts: it keeps the day it was completed
    supabase.from("list_items")
      .select("name, quantity, unit, checked_at, list_id, lists!inner(completed_at, receipts(purchased_at, status))")
      .eq("household_id", householdId).eq("checked", true).neq("list_id", listId).not("lists.completed_at", "is", null)
      .order("checked_at", { ascending: false, nullsFirst: false }).limit(1000),
    supabase.from("list_items").select("name, lists!inner(completed_at)")
      .eq("household_id", householdId).neq("list_id", listId).is("lists.completed_at", null).limit(1000),
  ]);
  const trips = new Map<string, NonNullable<typeof bought>>();
  for (const i of bought ?? []) trips.set(i.list_id, [...(trips.get(i.list_id) ?? []), i]);
  const purchases: Purchase[] = [...trips.values()].flatMap((items) => {
    const { completed_at, receipts } = items[0].lists as unknown as
      { completed_at: string; receipts: { purchased_at: string | null; status: string }[] };
    const day = shoppedOn({
      receiptDays: receipts.filter((r) => r.status === "confirmed").map((r) => r.purchased_at),
      ticked: items.map((i) => i.checked_at), completed_at,
    });
    return items.map(({ name, quantity, unit }) => ({ name, quantity, unit, day }));
  });
  const elsewhere = new Set((planned ?? []).map((i) => itemKey(i.name)));
  return usuals(purchases).filter((u) => !elsewhere.has(u.key));
}
