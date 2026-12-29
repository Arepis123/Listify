import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { LIST_SIZE_COOKIE, parseListSize } from "@/lib/list-size";
import { requireHousehold } from "@/lib/household";
import type { Category, List, ListItem, Receipt } from "@/lib/types";
import { ListView } from "./list-view";
import { itemKey } from "@/lib/item-names";
import { loadKnownNames, loadKnownStores } from "@/lib/known-names";
import { storeKey } from "@/lib/store-names";
import { orderForStore } from "@/lib/store-layouts";
import { priceBook } from "@/lib/estimate";
import { localDate } from "@/lib/spending";
import { loadBudgetLeft, loadPastItems, loadUsuals } from "@/lib/spending-data";

export default async function ListPage(props: PageProps<"/lists/[id]">) {
  const { id } = await props.params;
  const { supabase, household, userId } = await requireHousehold();
  const knownNames = loadKnownNames(supabase, household.id); // loads alongside the queries below
  const knownStores = loadKnownStores(supabase, household.id);
  const pastItems = loadPastItems(supabase, household.id);
  const budgetLeft = loadBudgetLeft(supabase, household.id);
  const usuals = loadUsuals(supabase, household.id, id);

  const [{ data: list }, { data: items }, { data: receipts }, { data: history }, { data: members }, { data: categories }] =
    await Promise.all([
      supabase.from("lists").select("*").eq("id", id).maybeSingle(),
      supabase.from("list_items").select("*").eq("list_id", id).order("position").order("created_at"),
      supabase.from("receipts").select("status, storage_path").eq("list_id", id),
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
  // deleted (e.g. opened from an older notification): back to Lists, saying why
  if (!list) redirect("/?gone=1");

  // grouped in the aisle order of the store this list is for, if that store has its own order
  const { data: layout } = list.store_name
    ? await supabase.from("store_layouts").select("category_ids")
      .eq("household_id", household.id).eq("store_key", storeKey(list.store_name)).maybeSingle()
    : { data: null };
  const orderedCategories = orderForStore((categories ?? []) as Category[], layout?.category_ids as string[] | undefined);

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
      receipts={(receipts ?? []) as Pick<Receipt, "status" | "storage_path">[]}
      known={known}
      stores={await knownStores}
      knownCategories={knownCategories}
      categories={orderedCategories}
      userId={userId}
      today={localDate(new Date().toISOString())}
      listSize={parseListSize((await cookies()).get(LIST_SIZE_COOKIE)?.value)}
      prices={priceBook(await pastItems, list.store_name)}
      // a list of another household (opened from a notification) isn't paid from this one's budget
      budgetLeft={list.household_id === household.id ? await budgetLeft : null}
      usuals={list.household_id === household.id ? await usuals : []}
      memberNames={Object.fromEntries((members ?? []).map((m) => [m.user_id, m.display_name]))}
    />
  );
}
