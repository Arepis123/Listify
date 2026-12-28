import type { SupabaseClient } from "@supabase/supabase-js";
import { type Known, type Merge, knownNames, withMerged } from "./item-names";

/**
 * Item names the household already uses, most used first: from its lists and from confirmed
 * receipts ("Kimball Tomato Sauce 325g"), each with the names merged into it. Used for suggestions
 * while typing and for naming receipt lines that aren't on a list.
 */
export async function loadKnownNames(supabase: SupabaseClient, householdId: string, limit = 500): Promise<Known[]> {
  const [{ data: listed }, { data: bought }, merges] = await Promise.all([
    supabase.from("list_items").select("name").eq("household_id", householdId)
      .order("created_at", { ascending: false }).limit(800),
    supabase.from("price_history").select("item_name").eq("household_id", householdId)
      .order("purchased_at", { ascending: false }).limit(800),
    loadMerges(supabase, householdId),
  ]);
  return withMerged(knownNames([
    ...(listed ?? []).map((l) => l.name as string),
    ...(bought ?? []).map((b) => b.item_name as string),
  ]).slice(0, limit), merges);
}

/** Names this household merged into another one (Prices → Merge items), latest first. */
export async function loadMerges(supabase: SupabaseClient, householdId: string): Promise<Merge[]> {
  const { data } = await supabase.from("item_merges").select("from_key, from_name, to_name")
    .eq("household_id", householdId).order("merged_at", { ascending: false }).order("from_name").limit(1000);
  return (data ?? []) as Merge[];
}

/**
 * Stores this household has shopped at or planned for, most used first (one spelling each).
 * Offered as one-tap choices when picking a list's store.
 */
export async function loadKnownStores(supabase: SupabaseClient, householdId: string, limit = 8): Promise<string[]> {
  const [{ data: lists }, { data: receipts }] = await Promise.all([
    supabase.from("lists").select("store_name").eq("household_id", householdId).not("store_name", "is", null)
      .order("created_at", { ascending: false }).limit(300),
    supabase.from("receipts").select("store_name").eq("household_id", householdId).not("store_name", "is", null)
      .order("created_at", { ascending: false }).limit(300),
  ]);
  const byKey = new Map<string, Map<string, number>>();
  for (const r of [...(lists ?? []), ...(receipts ?? [])]) {
    const name = String(r.store_name ?? "").trim().replace(/\s+/g, " ");
    if (!name || name.length > 40) continue; // long OCR headers ("… SDN BHD") aren't useful choices
    const k = name.toLowerCase();
    const spellings = byKey.get(k) ?? new Map<string, number>();
    spellings.set(name, (spellings.get(name) ?? 0) + 1);
    byKey.set(k, spellings);
  }
  return [...byKey.values()]
    .map((sp) => {
      const [name] = [...sp.entries()].sort((a, b) => b[1] - a[1])[0];
      return { name, n: [...sp.values()].reduce((s, v) => s + v, 0) };
    })
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((s) => s.name);
}
