import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { budgetFor } from "@/lib/budget";
import { UNCATEGORISED } from "@/lib/categories";
import { monthSummaryMessage, notifyHousehold, shopMessage } from "@/lib/push";
import { addDays } from "@/lib/shop-day";
import { addMonths, biggestCategory, localDate, summariseMonth } from "@/lib/spending";
import { loadBudgets, loadSpending } from "@/lib/spending-data";

/**
 * Remind each household of the lists it planned for today, once per list. Lists being shopped
 * already, and past trips being corrected, are left alone. Never throws.
 */
export async function remindShopping(db: SupabaseClient, now = new Date()): Promise<number> {
  try {
    const today = localDate(now.toISOString());
    // marked as reminded first, in one step: better to miss a reminder than to send it twice
    const { data: lists, error } = await db.from("lists").update({ reminded_on: today })
      .eq("shop_on", today).eq("status", "planning").is("completed_at", null).is("reminded_on", null)
      .select("id, title, store_name, household_id, list_items(id)");
    if (error) throw new Error(error.message);
    // to a phone that's off until tomorrow, "Shopping today" would be wrong
    const ttl = Math.floor((Date.parse(`${addDays(today, 1)}T00:00:00+08:00`) - now.getTime()) / 1000);
    const sent = await Promise.all((lists ?? []).map((l) =>
      notifyHousehold(db, l.household_id as string, shopMessage({
        id: l.id as string, title: l.title as string, store: l.store_name as string | null, items: l.list_items.length,
      }), { kind: "reminders", ttl })));
    return sent.reduce((s, n) => s + n, 0);
  } catch (e) {
    console.error("reminders: could not remind about shopping", e);
    return 0;
  }
}

/** The 1st is the day for it; the two days after are for when it couldn't be sent */
const LAST_DAY = 3;

/**
 * At the start of a month, tell each household what it spent last month, once. Counted like the
 * Spending page. Households that spent nothing, or where nobody wants it, are skipped. Never throws.
 */
export async function sendMonthSummaries(db: SupabaseClient, now = new Date()): Promise<number> {
  const today = localDate(now.toISOString());
  if (Number(today.slice(8)) > LAST_DAY) return 0;
  const month = addMonths(today.slice(0, 7), -1);
  let sent = 0;
  try {
    const { data: subs, error } = await db.from("push_subscriptions").select("user_id").eq("notify_budget", true);
    if (error) throw new Error(error.message);
    const users = [...new Set((subs ?? []).map((s) => s.user_id as string))];
    if (!users.length) return 0;
    const [{ data: members, error: e2 }, { data: done, error: e3 }] = await Promise.all([
      db.from("household_members").select("household_id, households(name)").in("user_id", users),
      db.from("month_summaries").select("household_id").eq("month", `${month}-01`),
    ]);
    if (e2 || e3) throw new Error((e2 ?? e3)!.message);
    const told = new Set((done ?? []).map((d) => d.household_id as string));
    const households = new Map((members ?? []).filter((m) => !told.has(m.household_id as string))
      .map((m) => [m.household_id as string, (m.households as unknown as { name: string } | null)?.name ?? ""]));
    for (const [id, name] of households) {
      try {
        if (await sendMonthSummary(db, { id, name }, month)) sent++;
      } catch (e) {
        console.error("reminders: could not send a month's summary", e); // the others still get theirs
      }
    }
  } catch (e) {
    console.error("reminders: could not send month summaries", e);
  }
  return sent;
}

async function sendMonthSummary(db: SupabaseClient, household: { id: string; name: string }, month: string): Promise<boolean> {
  const before = addMonths(month, -1);
  const [spending, budgets, { data: cats }] = await Promise.all([
    loadSpending(db, household.id, before), loadBudgets(db, household.id),
    db.from("categories").select("id, name").eq("household_id", household.id),
  ]);
  const names = new Map((cats ?? []).map((c) => [c.id as string, c.name as string]));
  const summary = summariseMonth(spending, month, names, UNCATEGORISED.name);
  if (summary.total <= 0) return false;
  // only the run that adds the row goes on
  const { data: mine, error } = await db.from("month_summaries")
    .upsert({ household_id: household.id, month: `${month}-01` }, { onConflict: "household_id,month", ignoreDuplicates: true })
    .select("household_id");
  if (error) throw new Error(error.message);
  if (!mine?.length) return false;
  await notifyHousehold(db, household.id, monthSummaryMessage(household, {
    month, spent: summary.total, budget: budgetFor(budgets, month),
    before: summariseMonth(spending, before, names, UNCATEGORISED.name).total, top: biggestCategory(summary),
  }), { kind: "budget" });
  return true;
}
