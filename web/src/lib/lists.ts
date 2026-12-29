import type { SupabaseClient } from "@supabase/supabase-js";
import { bySoonest } from "@/lib/shop-day";
import type { List } from "@/lib/types";

/** A list as shown on the Lists page: enough to show progress, spend and receipt state. */
export type ListSummary = List & {
  list_items: { checked: boolean; line_total: number | null }[];
  receipts: { status: string }[];
};

/** Past trips per batch: the first batch comes with the page, the rest load while scrolling. */
export const PAST_PAGE = 50;

const SUMMARY = "*, list_items(checked, line_total), receipts(status)";

/** The day a list is planned for. Not once it's being shopped, or for a past trip that's being corrected. */
export function shopDay(l: Pick<List, "status" | "shop_on" | "completed_at">): string | null {
  return l.status === "planning" && !l.completed_at ? l.shop_on ?? null : null;
}

/** ilike pattern for a title search ("kenduri" -> "%kenduri%"), with % and _ taken literally */
function titlePattern(q: string): string | null {
  const t = q.trim().slice(0, 100);
  return t ? `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
}

/**
 * Lists still being planned or shopped: few at a time, so all of them (with a safety cap). Lists
 * being shopped come first (that's what you need in the store), then the ones with a shopping day,
 * soonest first, then the rest; newest first in each.
 */
export async function activeLists(supabase: SupabaseClient, householdId: string, search = ""): Promise<ListSummary[]> {
  let req = supabase.from("lists").select(SUMMARY)
    .eq("household_id", householdId).neq("status", "done")
    .order("created_at", { ascending: false }).limit(200);
  const like = titlePattern(search);
  if (like) req = req.ilike("title", like);
  const { data } = await req;
  const rank = (l: ListSummary) => (l.status === "shopping" ? 0 : 1);
  // stable: keeps newest first
  return ((data ?? []) as ListSummary[]).sort((a, b) => rank(a) - rank(b) || bySoonest({ shop_on: shopDay(a) }, { shop_on: shopDay(b) }));
}

/**
 * One batch of past trips, newest first. `after` is where the previous batch ended
 * ("created_at|id" of its last list), so batches never overlap or skip a list, even when new
 * trips are added in between. `next` is null when there are no more.
 */
export async function pastTrips(supabase: SupabaseClient, householdId: string, after: string | null = null, search = ""):
  Promise<{ lists: ListSummary[]; next: string | null }> {
  let req = supabase.from("lists").select(SUMMARY)
    .eq("household_id", householdId).eq("status", "done")
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(PAST_PAGE + 1); // one extra tells whether there's another batch
  const like = titlePattern(search);
  if (like) req = req.ilike("title", like);
  const cursor = parseCursor(after);
  if (cursor) {
    req = req.or(`created_at.lt."${cursor.at}",and(created_at.eq."${cursor.at}",id.lt.${cursor.id})`);
  }
  const { data, error } = await req;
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
