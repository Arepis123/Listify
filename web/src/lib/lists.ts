import type { SupabaseClient } from "@supabase/supabase-js";
import type { List } from "@/lib/types";

/** A list as shown on the Lists page: enough to show progress, spend and receipt state. */
export type ListSummary = List & {
  list_items: { checked: boolean; line_total: number | null }[];
  receipts: { status: string }[];
};

/** Past trips per batch: the first batch comes with the page, the rest load while scrolling. */
export const PAST_PAGE = 50;

const SUMMARY = "*, list_items(checked, line_total), receipts(status)";

/** Lists still being planned or shopped: few at a time, so all of them (with a safety cap). */
export async function activeLists(supabase: SupabaseClient, householdId: string): Promise<ListSummary[]> {
  const { data } = await supabase.from("lists").select(SUMMARY)
    .eq("household_id", householdId).neq("status", "done")
    .order("created_at", { ascending: false }).limit(200);
  return (data ?? []) as ListSummary[];
}

/**
 * One batch of past trips, newest first. `after` is where the previous batch ended
 * ("created_at|id" of its last list), so batches never overlap or skip a list, even when new
 * trips are added in between. `next` is null when there are no more.
 */
export async function pastTrips(supabase: SupabaseClient, householdId: string, after: string | null = null):
  Promise<{ lists: ListSummary[]; next: string | null }> {
  let q = supabase.from("lists").select(SUMMARY)
    .eq("household_id", householdId).eq("status", "done")
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(PAST_PAGE + 1); // one extra tells whether there's another batch
  const cursor = parseCursor(after);
  if (cursor) {
    q = q.or(`created_at.lt."${cursor.at}",and(created_at.eq."${cursor.at}",id.lt.${cursor.id})`);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as ListSummary[];
  const lists = rows.slice(0, PAST_PAGE);
  const last = lists[lists.length - 1];
  return { lists, next: rows.length > PAST_PAGE && last ? `${last.created_at}|${last.id}` : null };
}

/** Only well-formed cursors are put into the query. */
function parseCursor(s: string | null): { at: string; id: string } | null {
  if (!s) return null;
  const [at, id] = s.split("|");
  const ok = /^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)$/.test(at ?? "") && /^[0-9a-f-]{36}$/.test(id ?? "");
  return ok ? { at, id } : null;
}
