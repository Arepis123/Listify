import type { SupabaseClient } from "@supabase/supabase-js";
import { type Known, knownNames } from "./item-names";

/**
 * Item names the household already uses, most used first: from its lists and from confirmed
 * receipts ("Kimball Tomato Sauce 325g"). Used for suggestions while typing and for naming
 * receipt lines that aren't on a list.
 */
export async function loadKnownNames(supabase: SupabaseClient, householdId: string, limit = 500): Promise<Known[]> {
  const [{ data: listed }, { data: bought }] = await Promise.all([
    supabase.from("list_items").select("name").eq("household_id", householdId)
      .order("created_at", { ascending: false }).limit(800),
    supabase.from("price_history").select("item_name").eq("household_id", householdId)
      .order("purchased_at", { ascending: false }).limit(800),
  ]);
  return knownNames([
    ...(listed ?? []).map((l) => l.name as string),
    ...(bought ?? []).map((b) => b.item_name as string),
  ]).slice(0, limit);
}
