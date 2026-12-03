import { requireHousehold } from "@/lib/household";
import { HouseholdForm } from "../settings-form";
import { freeStorageGb } from "@/lib/photos";
import { Subpage, SubpageHeader } from "../menu";

export default async function HouseholdSettingsPage() {
  const { supabase, household, personal } = await requireHousehold();
  const { count } = await supabase.from("receipts").select("*", { count: "exact", head: true })
    .eq("household_id", household.id).not("storage_path", "is", null);
  return (
    <Subpage>
      <SubpageHeader title={personal ? "Personal space" : "Household"}
        description={personal ? "Only you can see this space." : "Shared by everyone in it."} />
      <HouseholdForm householdName={household.name} keepImages={household.keep_receipt_images}
        storedImages={count ?? 0} personal={personal} freeGb={freeStorageGb()} />
    </Subpage>
  );
}
