import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { alertLevel, budgetFor, daysLeftText } from "@/lib/budget";
import { budgetMessage, notifyHousehold } from "@/lib/push";
import { localDate } from "@/lib/spending";
import { loadBudgets, loadMonthSpent } from "@/lib/spending-data";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * After spending was added: when that takes this month to 80% or 100% of its budget for the first
 * time, tell the rest of the household, and return the text to show the person who added it.
 * Spending dated in another month never alerts.
 * @param date when the money was spent, yyyy-mm-dd
 */
export async function checkBudget(supabase: SupabaseClient, householdId: string, date: string | null, userId: string):
  Promise<{ title: string; body: string } | null> {
  const today = localDate(new Date().toISOString());
  const month = today.slice(0, 7);
  if (!date?.startsWith(month)) return null;
  const budget = budgetFor(await loadBudgets(supabase, householdId), month);
  if (budget === null) return null;
  const spent = await loadMonthSpent(supabase, householdId, month);
  const level = alertLevel(spent, budget);
  if (!level) return null;

  // each level is sent once a month: only the request that adds its row goes on. Going straight
  // past 100% uses up the 80% one too.
  const admin = createAdminClient();
  const { data: added, error } = await admin.from("budget_alerts")
    .upsert((level === 100 ? [80, 100] : [80]).map((l) => ({ household_id: householdId, month: `${month}-01`, level: l })),
      { onConflict: "household_id,month,level", ignoreDuplicates: true })
    .select("level");
  if (error) console.error("budget: could not record the alert", error.message);
  if (!added?.some((a) => a.level === level)) return null;

  const { data: household } = await supabase.from("households").select("name").eq("id", householdId).maybeSingle();
  const msg = budgetMessage({ id: householdId, name: (household?.name as string | undefined) ?? "" },
    { month, spent, budget, daysLeft: daysLeftText(today) });
  // sending can take seconds: don't keep the person who just saved waiting for it
  after(() => notifyHousehold(admin, householdId, msg.push, { kind: "budget", exceptUserId: userId }));
  return { title: msg.push.title, body: msg.own };
}
