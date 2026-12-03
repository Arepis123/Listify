import { requireHousehold } from "@/lib/household";
import { loadKnownStores } from "@/lib/known-names";
import { orderForStore } from "@/lib/store-layouts";
import { storeKey } from "@/lib/store-names";
import type { Category } from "@/lib/types";
import { CategoriesEditor } from "../categories-editor";
import { StoreOrderEditor } from "../store-order-editor";
import { StoreTabs } from "../store-select";
import { Subpage, SubpageHeader } from "../menu";

/**
 * Categories and their order: the default (any list), or a store's own aisle order, used for
 * lists planned for that store.
 */
export default async function CategoriesPage(props: PageProps<"/settings/categories">) {
  const { store: storeParam } = (await props.searchParams) as { store?: string };
  const store = (storeParam ?? "").trim().slice(0, 40);
  const { supabase, household } = await requireHousehold();
  const [{ data: categories }, { data: layouts }, known] = await Promise.all([
    supabase.from("categories").select("*").eq("household_id", household.id).order("position").order("created_at"),
    supabase.from("store_layouts").select("store_key, store_name, category_ids").eq("household_id", household.id),
    loadKnownStores(supabase, household.id, 20),
  ]);
  const cats = (categories ?? []) as Category[];

  // tabs: stores with their own order; stores used before without one are offered when adding
  const ownOrders = (layouts ?? []).map((l) => l.store_name as string).sort((a, b) => a.localeCompare(b));
  const otherStores = known.filter((k) => !ownOrders.some((s) => storeKey(s) === storeKey(k)));
  const layout = store ? (layouts ?? []).find((l) => l.store_key === storeKey(store)) : undefined;

  return (
    <Subpage>
      <SubpageHeader title="Categories"
        description={layout
          ? `The order you walk ${store}. Lists planned for it are grouped this way.`
          : "The default order, for lists without a store or a store without its own. Drag the handle to match your usual walk; tap a name to rename it."} />
      <StoreTabs householdId={household.id} value={layout ? (layout.store_name as string) : ""}
        ownOrders={ownOrders} otherStores={otherStores} defaultOrder={cats.map((c) => c.id)} />
      {layout ? (
        <StoreOrderEditor key={storeKey(store)} householdId={household.id} store={layout?.store_name as string ?? store}
          categories={orderForStore(cats, layout?.category_ids as string[] | undefined)} hasOwnOrder={!!layout} />
      ) : (
        <CategoriesEditor householdId={household.id} initial={cats} />
      )}
    </Subpage>
  );
}
