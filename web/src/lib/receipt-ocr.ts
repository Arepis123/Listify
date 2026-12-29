import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { matchLines, receiptKey } from "@/lib/matching";
import { itemKey } from "@/lib/item-names";
import { mergeDuplicateLines } from "@/lib/receipt-lines";
import { loadKnownNames, loadKnownStores } from "@/lib/known-names";
import { pickStore } from "@/lib/store-names";
import type { OcrResult, Receipt } from "@/lib/types";

/** Turn an OCR result into receipt lines matched against the list, and mark the receipt for review. */
export async function saveOcrResult(supabase: SupabaseClient, receipt: Receipt, ocr: OcrResult) {
  if (!ocr.lines?.length) {
    return markFailed(supabase, receipt.id, "No items found on this receipt. Try a clearer, flatter photo.");
  }
  // the same product scanned several times → one line with the quantity added up
  const lines = mergeDuplicateLines(ocr.lines);

  const [{ data: items }, { data: aliasRows }, known, stores, { data: storeAliasRows }, { data: elsewhere }] = await Promise.all([
    receipt.list_id
      ? supabase.from("list_items").select("id, name").eq("list_id", receipt.list_id)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    supabase.from("item_aliases").select("receipt_key, item_name").eq("household_id", receipt.household_id),
    loadKnownNames(supabase, receipt.household_id),
    loadKnownStores(supabase, receipt.household_id, 50),
    supabase.from("store_aliases").select("receipt_key, store_name").eq("household_id", receipt.household_id),
    // items on the trip's other receipts
    receipt.list_id
      ? supabase.from("receipt_lines").select("matched_item_id, raw_name, receipts!inner(list_id)")
        .eq("receipts.list_id", receipt.list_id).neq("receipt_id", receipt.id).eq("excluded", false).not("matched_item_id", "is", null)
      : Promise.resolve({ data: [] as { matched_item_id: string; raw_name: string }[] }),
  ]);
  const boughtAs = new Map<string, string[]>();
  for (const l of elsewhere ?? []) {
    boughtAs.set(l.matched_item_id, [...(boughtAs.get(l.matched_item_id) ?? []), receiptKey(l.raw_name)]);
  }
  // "JIMART SUPERMARKET SDN BHD" -> a correction made before, a store already used, or tidied
  const store = pickStore(ocr, stores,
    new Map((storeAliasRows ?? []).map((a) => [a.receipt_key as string, a.store_name as string])));
  const aliases = new Map((aliasRows ?? []).map((a) => [a.receipt_key as string, a.item_name as string]));
  // lines not on the list start out named after a name the household already uses, if it's a
  // confident match ("PISANG CAV" -> "Bananas"); otherwise the receipt text, tidied
  // (a merged name found here is saved as the one that was kept: see the item_merges migration)
  const aka = new Map(known.map((k) => [itemKey(k.name), k.aka]));
  const matches = matchLines({
    lines, aliases, known: known.flatMap((k) => [k.name, ...(k.aka ?? [])]),
    items: (items ?? []).map((i) => ({ ...i, aka: aka.get(itemKey(i.name)), boughtAs: boughtAs.get(i.id) })),
  });

  // a re-scan replaces previous lines
  await supabase.from("receipt_lines").delete().eq("receipt_id", receipt.id);
  const { error } = await supabase.from("receipt_lines").insert(
    lines.map((l, i) => ({
      receipt_id: receipt.id,
      household_id: receipt.household_id,
      position: i,
      raw_name: l.raw_name,
      quantity: l.quantity,
      unit_price: l.unit_price,
      line_total: l.line_total,
      is_discount: l.is_discount,
      unit: l.unit ?? null,
      ...matches[i],
    })),
  );
  if (error) return markFailed(supabase, receipt.id, `Could not save lines: ${error.message}`);

  await supabase.from("receipts").update({
    status: "review",
    error: null,
    store_name: store.name,
    store_raw: store.raw,
    purchased_at: ocr.purchased_at,
    total: ocr.total,
    raw_text: ocr.raw_text,
  }).eq("id", receipt.id);
  return { ok: true as const, lines: lines.length, merged: ocr.lines.length - lines.length };
}

export async function markFailed(supabase: SupabaseClient, receiptId: string, message: string) {
  await supabase.from("receipts").update({ status: "failed", error: message }).eq("id", receiptId);
  return { ok: false as const, error: message };
}
