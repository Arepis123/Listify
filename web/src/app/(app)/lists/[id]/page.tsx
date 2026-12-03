import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { LIST_SIZE_COOKIE, parseListSize } from "@/lib/list-size";
import { requireHousehold } from "@/lib/household";
import type { Category, List, ListItem, Receipt } from "@/lib/types";
import { ListView } from "./list-view";
import { itemKey } from "@/lib/item-names";
import { loadKnownNames } from "@/lib/known-names";

export default async function ListPage(props: PageProps<"/lists/[id]">) {
  const { id } = await props.params;
  const { supabase, household, userId } = await requireHousehold();
  const knownNames = loadKnownNames(supabase, household.id); // loads alongside the queries below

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

  // the category the household last used for each item (history is newest first); "Apple" and
  // "Apples" count as the same item
  const knownCategories: Record<string, string> = {};
  for (const { name, category_id } of history ?? []) {
    const k = itemKey(name);
    if (category_id && !knownCategories[k]) knownCategories[k] = category_id;
  }
  // names the household already uses, most used first: suggested while typing in the Add field
  const known = await knownNames;

  return (
    <ListView
      initialList={list as List}
      initialItems={(items ?? []) as ListItem[]}
      receipt={(receipts?.[0] ?? null) as Receipt | null}
      known={known}
      knownCategories={knownCategories}
      categories={(categories ?? []) as Category[]}
      userId={userId}
      listSize={parseListSize((await cookies()).get(LIST_SIZE_COOKIE)?.value)}
      memberNames={Object.fromEntries((members ?? []).map((m) => [m.user_id, m.display_name]))}
    />
  );
}
