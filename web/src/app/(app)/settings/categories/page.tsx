import { requireHousehold } from "@/lib/household";
import type { Category } from "@/lib/types";
import { CategoriesEditor } from "../categories-editor";
import { Subpage, SubpageHeader } from "../menu";

export default async function CategoriesPage() {
  const { supabase, household } = await requireHousehold();
  const { data: categories } = await supabase.from("categories").select("*")
    .eq("household_id", household.id).order("position").order("created_at");
  return (
    <Subpage>
      <SubpageHeader title="Categories"
        description="Lists are grouped in this order. Drag the handle to match your usual store walk; tap a name to rename it." />
      <CategoriesEditor householdId={household.id} initial={(categories ?? []) as Category[]} />
    </Subpage>
  );
}
