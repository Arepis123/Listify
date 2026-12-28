import { requireHousehold } from "@/lib/household";
import { itemKey } from "@/lib/item-names";
import { loadMerges } from "@/lib/known-names";
import { Subpage, SubpageHeader } from "../../settings/menu";
import { type HouseholdItem, MergePicker } from "./merge-picker";
import { MergedNames } from "./merged-names";

export const metadata = { title: "Merge items · Listify" };

/**
 * One item under two names ("Susu formula", "Susu aydan"): pick both and the name to keep. How a
 * merge works is in the item_merges migration.
 */
export default async function MergePage(props: PageProps<"/prices/merge">) {
  const { item } = (await props.searchParams) as { item?: string };
  const { supabase, household } = await requireHousehold();
  const [{ data }, merges] = await Promise.all([
    supabase.rpc("household_items", { p_household: household.id }),
    loadMerges(supabase, household.id),
  ]);
  // A to Z, so names that start the same are next to each other
  const items = ((data ?? []) as Omit<HouseholdItem, "key">[])
    .map((i) => ({ ...i, key: itemKey(i.name) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // opened from an item in Prices: that one is picked already
  const first = item ? items.find((i) => i.key === itemKey(item)) : undefined;

  return (
    <Subpage>
      <SubpageHeader title="Merge items" back={{ href: "/prices", label: "Prices" }}
        description={first
          ? `Pick the other names for ${first.name}. Then choose which name to keep.`
          : "Pick the names that are the same item. Then choose which name to keep."} />
      {merges.length > 0 && <MergedNames merges={merges} />}
      <MergePicker key={first?.key ?? ""} items={items} picked={first ? [first.key] : []} />
    </Subpage>
  );
}
