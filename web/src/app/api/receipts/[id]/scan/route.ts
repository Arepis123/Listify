import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ocrConfig } from "@/lib/ocr";
import { matchLines } from "@/lib/matching";
import type { OcrResult, Receipt } from "@/lib/types";

export const dynamic = "force-dynamic";
// Vercel Hobby allows up to 60s without extra config; the client wakes the OCR server first.
export const maxDuration = 60;

export async function POST(_req: Request, ctx: RouteContext<"/api/receipts/[id]/scan">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // RLS guarantees the caller belongs to this receipt's household
  const { data: receipt } = await supabase.from("receipts").select("*").eq("id", id).maybeSingle<Receipt>();
  if (!receipt) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!receipt.storage_path) return NextResponse.json({ error: "no image uploaded" }, { status: 400 });
  if (receipt.status === "confirmed") return NextResponse.json({ error: "already confirmed" }, { status: 409 });

  await supabase.from("receipts").update({ status: "processing", error: null }).eq("id", id);

  const fail = async (message: string, status = 502) => {
    await supabase.from("receipts").update({ status: "failed", error: message }).eq("id", id);
    return NextResponse.json({ error: message }, { status });
  };

  const { data: signed, error: signErr } = await supabase.storage
    .from("receipts")
    .createSignedUrl(receipt.storage_path, 120);
  if (signErr || !signed) return fail(`Could not read image: ${signErr?.message}`);

  let ocr: OcrResult;
  try {
    const { url, key } = ocrConfig();
    const res = await fetch(`${url}/scan`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ image_url: signed.signedUrl }),
      signal: AbortSignal.timeout(50_000),
      cache: "no-store",
    });
    if (!res.ok) return fail(`OCR service error (${res.status}): ${(await res.text()).slice(0, 200)}`);
    ocr = (await res.json()) as OcrResult;
  } catch (e) {
    return fail(e instanceof Error && e.name === "TimeoutError"
      ? "The OCR server took too long. It may still be waking up — try again."
      : `Could not reach OCR server: ${e instanceof Error ? e.message : e}`);
  }

  if (!ocr.lines?.length) return fail("No items found on this receipt. Try a clearer, flatter photo.", 422);

  const [{ data: items }, { data: aliasRows }] = await Promise.all([
    receipt.list_id
      ? supabase.from("list_items").select("id, name").eq("list_id", receipt.list_id)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    supabase.from("item_aliases").select("receipt_key, item_name").eq("household_id", receipt.household_id),
  ]);
  const aliases = new Map((aliasRows ?? []).map((a) => [a.receipt_key as string, a.item_name as string]));
  const matches = matchLines({ lines: ocr.lines, items: items ?? [], aliases });

  // re-scan replaces previous lines
  await supabase.from("receipt_lines").delete().eq("receipt_id", id);
  const { error: insErr } = await supabase.from("receipt_lines").insert(
    ocr.lines.map((l, i) => ({
      receipt_id: id,
      household_id: receipt.household_id,
      position: i,
      raw_name: l.raw_name,
      quantity: l.quantity,
      unit_price: l.unit_price,
      line_total: l.line_total,
      is_discount: l.is_discount,
      ...matches[i],
    })),
  );
  if (insErr) return fail(`Could not save lines: ${insErr.message}`, 500);

  await supabase
    .from("receipts")
    .update({
      status: "review",
      store_name: ocr.store_name,
      purchased_at: ocr.purchased_at,
      total: ocr.total,
      raw_text: ocr.raw_text,
    })
    .eq("id", id);

  return NextResponse.json({ ok: true, lines: ocr.lines.length });
}
