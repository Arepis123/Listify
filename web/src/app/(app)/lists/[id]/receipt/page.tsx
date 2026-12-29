import { redirect } from "next/navigation";
import { requireHousehold } from "@/lib/household";
import type { List, ListItem, Receipt, ReceiptLine } from "@/lib/types";
import { ReceiptFlow, type TripReceipt } from "./receipt-flow";
import { itemKey } from "@/lib/item-names";
import { loadKnownNames } from "@/lib/known-names";
import { photoLinks } from "@/lib/photos";

export default async function ReceiptPage(props: PageProps<"/lists/[id]/receipt">) {
  const { id } = await props.params;
  const { supabase, household } = await requireHousehold();
  const knownNames = loadKnownNames(supabase, household.id); // alongside the queries below

  const [{ data: list }, { data: receiptRows }, { data: items }, { data: weighed }] = await Promise.all([
    supabase.from("lists").select("*").eq("id", id).maybeSingle(),
    supabase.from("receipts").select("*").eq("list_id", id).order("created_at"),
    supabase.from("list_items").select("*").eq("list_id", id).order("position"),
    // items this household has bought by weight before: their lines ask for the weight
    supabase.from("price_history").select("item_name").eq("household_id", household.id).eq("unit", "kg").limit(1000),
  ]);
  // deleted (e.g. opened from an older notification): back to Lists, saying why
  if (!list) redirect("/?gone=1");
  const receipts = (receiptRows ?? []) as Receipt[];

  // every photo of each receipt, top to bottom (a long one may be in parts)
  const paths = receipts.map((x) => (x.storage_path ? [x.storage_path, ...(x.extra_paths ?? [])] : []));
  const [{ data: lineRows }, links] = await Promise.all([
    receipts.length
      ? supabase.from("receipt_lines").select("*").in("receipt_id", receipts.map((x) => x.id)).order("position")
      : Promise.resolve({ data: [] }),
    paths.flat().length ? photoLinks(supabase, paths.flat(), 3600) : Promise.resolve([]),
  ]);
  const lines = (lineRows ?? []) as ReceiptLine[];
  const urls = new Map(paths.flat().map((p, i) => [p, links[i]]));
  const trip: TripReceipt[] = receipts.map((receipt, i) => ({
    receipt,
    lines: lines.filter((l) => l.receipt_id === receipt.id),
    imageUrls: paths[i].map((p) => urls.get(p)).filter((u): u is string => !!u),
  }));

  return (
    <ReceiptFlow
      list={list as List}
      items={(items ?? []) as ListItem[]}
      receipts={trip}
      keepImages={household.keep_receipt_images}
      weighedNames={[...new Set((weighed ?? []).map((w) => itemKey(w.item_name as string)))]}
      known={await knownNames}
    />
  );
}
