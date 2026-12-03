import { redirect } from "next/navigation";
import { requireHousehold } from "@/lib/household";
import type { List, ListItem, Receipt, ReceiptLine } from "@/lib/types";
import { ReceiptFlow } from "./receipt-flow";
import { itemKey } from "@/lib/item-names";
import { loadKnownNames } from "@/lib/known-names";
import { photoLinks } from "@/lib/photos";

export default async function ReceiptPage(props: PageProps<"/lists/[id]/receipt">) {
  const { id } = await props.params;
  const { supabase, household } = await requireHousehold();
  const knownNames = loadKnownNames(supabase, household.id); // alongside the queries below

  const [{ data: list }, { data: receipts }, { data: items }, { data: weighed }] = await Promise.all([
    supabase.from("lists").select("*").eq("id", id).maybeSingle(),
    supabase.from("receipts").select("*").eq("list_id", id).order("created_at", { ascending: false }).limit(1),
    supabase.from("list_items").select("*").eq("list_id", id).order("position"),
    // items this household has bought by weight before: their lines ask for the weight
    supabase.from("price_history").select("item_name").eq("household_id", household.id).eq("unit", "kg").limit(1000),
  ]);
  // deleted (e.g. opened from an older notification): back to Lists, saying why
  if (!list) redirect("/?gone=1");
  const receipt = (receipts?.[0] ?? null) as Receipt | null;

  let lines: ReceiptLine[] = [];
  let imageUrls: string[] = [];
  if (receipt) {
    const { data } = await supabase.from("receipt_lines").select("*").eq("receipt_id", receipt.id).order("position");
    lines = (data ?? []) as ReceiptLine[];
    // every photo of the receipt, top to bottom (a long one may be in parts)
    const paths = receipt.storage_path ? [receipt.storage_path, ...(receipt.extra_paths ?? [])] : [];
    if (paths.length) imageUrls = (await photoLinks(supabase, paths, 3600)).filter((u): u is string => !!u);
  }

  return (
    <ReceiptFlow
      list={list as List}
      items={(items ?? []) as ListItem[]}
      initialReceipt={receipt}
      initialLines={lines}
      imageUrls={imageUrls}
      keepImages={household.keep_receipt_images}
      weighedNames={[...new Set((weighed ?? []).map((w) => itemKey(w.item_name as string)))]}
      known={await knownNames}
    />
  );
}
