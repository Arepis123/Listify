import { notFound } from "next/navigation";
import { requireHousehold } from "@/lib/household";
import type { List, ListItem, Receipt } from "@/lib/types";
import { ListView } from "./list-view";

export default async function ListPage(props: PageProps<"/lists/[id]">) {
  const { id } = await props.params;
  const { supabase, household, userId } = await requireHousehold();

  const [{ data: list }, { data: items }, { data: receipts }, { data: history }, { data: members }] =
    await Promise.all([
      supabase.from("lists").select("*").eq("id", id).maybeSingle(),
      supabase.from("list_items").select("*").eq("list_id", id).order("position").order("created_at"),
      supabase.from("receipts").select("*").eq("list_id", id).order("created_at", { ascending: false }).limit(1),
      supabase
        .from("list_items")
        .select("name")
        .eq("household_id", household.id)
        .neq("list_id", id)
        .order("created_at", { ascending: false })
        .limit(800),
      supabase.from("household_members").select("user_id, display_name").eq("household_id", household.id),
    ]);
  if (!list) notFound();

  // most frequently bought items, for one-tap adding
  const freq = new Map<string, { name: string; n: number }>();
  for (const { name } of history ?? []) {
    const k = name.trim().toLowerCase();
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
      userId={userId}
      memberNames={Object.fromEntries((members ?? []).map((m) => [m.user_id, m.display_name]))}
    />
  );
}
