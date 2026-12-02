import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { LIST_SIZE_COOKIE, parseListSize } from "@/lib/list-size";
import { requireHousehold } from "@/lib/household";
import type { Category, List, ListItem, Receipt } from "@/lib/types";
import { ListView } from "./list-view";
import { itemKey, knownNames } from "@/lib/item-names";

export default async function ListPage(props: PageProps<"/lists/[id]">) {
  const { id } = await props.params;
  const { supabase, household, userId } = await requireHousehold();

  const [{ data: list }, { data: items }, { data: receipts }, { data: history }, { data: members }, { data: categories }, { data: bought }] =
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
      // names from scanned receipts too ("Kimball Tomato Sauce 325g"), for suggestions
      supabase.from("price_history").select("item_name").eq("household_id", household.id)
        .order("purchased_at", { ascending: false }).limit(800),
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
  const known = knownNames([
    ...(history ?? []).map((h) => h.name as string),
    ...(bought ?? []).map((b) => b.item_name as string),
  ]).slice(0, 500);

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
