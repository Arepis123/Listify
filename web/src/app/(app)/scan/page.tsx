import { requireHousehold } from "@/lib/household";
import { itemKey } from "@/lib/item-names";
import { loadKnownNames } from "@/lib/known-names";
import { ReceiptFlow, type TripReceipt } from "../lists/[id]/receipt/receipt-flow";

const NONE: TripReceipt[] = [];

/**
 * Bought something without a list: start from the receipt. The trip is created when the photo
 * is picked; confirming the receipt fills it with what was bought and files it under Past trips.
 */
export default async function ScanPage() {
  const { supabase, household } = await requireHousehold();
  const knownNames = loadKnownNames(supabase, household.id); // alongside the queries below
  const { data: weighed } = await supabase.from("price_history").select("item_name")
    .eq("household_id", household.id).eq("unit", "kg").limit(1000);
  return (
    <ReceiptFlow list={null} items={[]} receipts={NONE}
      keepImages={household.keep_receipt_images}
      weighedNames={[...new Set((weighed ?? []).map((w) => itemKey(w.item_name as string)))]}
      known={await knownNames} />
  );
}
