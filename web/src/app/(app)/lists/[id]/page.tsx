import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { LIST_SIZE_COOKIE, parseListSize } from "@/lib/list-size";
import { requireHousehold } from "@/lib/household";
import type { Category, List, ListItem, Receipt } from "@/lib/types";
import { ListView } from "./list-view";

export default async function ListPage(props: PageProps<"/lists/[id]">) {
  const { id } = await props.params;
  const { supabase, household, userId } = await requireHousehold();

  const [{ data: list }, { data: items }, { data: receipts }, { data: history }, { data: members }, { data: categories }] =
    await Promise.all([
      supabase.from("lists").select("*").eq("id", id).maybeSingle(),
      supabase.from("list_items").select("*").eq("list_id", id).order("position").order("created_at"),
      supabase.from("receipts").select("*").eq("list_id", id).order("created_at", { ascending: false }).limit(1),
      supabase
        .from("list_items")
        .select("name, category_id")
        .eq("household_id", household.id)
        .neq("list_id", id)
        .order("created_at", { ascending: false })
        .limit(800),
      supabase.from("household_members").select("user_id, display_name").eq("household_id", household.id),
      supabase.from("categories").select("*").eq("household_id", household.id).order("position").order("created_at"),
    ]);
  if (!list) notFound();

  // most frequently bought items, for one-tap adding, plus the category the
  // household last used for each name (history is newest first)
  const freq = new Map<string, { name: string; n: number }>();
  const knownCategories: Record<string, string> = {};
  for (const { name, category_id } of history ?? []) {
    const k = name.trim().toLowerCase();
    if (category_id && !knownCategories[k]) knownCategories[k] = category_id;
    const cur = freq.get(k);
    if (cur) cur.n++;
    else freq.set(k, { name: name.trim(), n: 1 });
  }
  const suggestions = [...freq.values()].sort((a, b) => b.n - a.n).slice(0, 30).map((f) => f.name);

  return (
    <ListView
      initialList={list as List}
      initialItems={(items ?? []) as ListItem[]}
      receipt={(receipts?.[0] ?? null) as Receipt | null}
      suggestions={suggestions}
      knownCategories={knownCategories}
      categories={(categories ?? []) as Category[]}
      userId={userId}
      listSize={parseListSize((await cookies()).get(LIST_SIZE_COOKIE)?.value)}
      memberNames={Object.fromEntries((members ?? []).map((m) => [m.user_id, m.display_name]))}
    />
  );
}
