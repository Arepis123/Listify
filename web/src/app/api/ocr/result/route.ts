import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ocrConfig } from "@/lib/ocr";
import { markFailed, saveOcrResult } from "@/lib/receipt-ocr";
import { notifyHousehold, receiptMessage } from "@/lib/push";
import type { OcrResult, Receipt } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(header: string | null, key: string): boolean {
  const token = Buffer.from((header ?? "").replace(/^Bearer\s+/i, ""));
  const expected = Buffer.from(key);
  return token.length === expected.length && timingSafeEqual(token, expected);
}

/**
 * Called by the OCR service when a receipt has been read (it can take minutes on the free
 * server). No user session here: the shared OCR_API_KEY proves it's our OCR service, and the
 * admin client writes the lines on the household's behalf.
 */
export async function POST(req: Request) {
  const { key } = ocrConfig();
  if (!authorized(req.headers.get("authorization"), key)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as
    | { receipt_id?: string; ok?: boolean; result?: OcrResult; error?: string }
    | null;
  if (!body?.receipt_id) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const supabase = createAdminClient();
  const { data: receipt } = await supabase.from("receipts").select("*").eq("id", body.receipt_id).maybeSingle<Receipt>();
  if (!receipt) return NextResponse.json({ error: "not found" }, { status: 404 });
  // already confirmed, or a newer photo was sent meanwhile: ignore this stale result
  if (receipt.status !== "processing") return NextResponse.json({ ok: true, ignored: receipt.status });
  const attempt = new URL(req.url).searchParams.get("attempt");
  if (attempt && receipt.ocr_queued_at && new Date(attempt).getTime() !== new Date(receipt.ocr_queued_at).getTime()) {
    return NextResponse.json({ ok: true, ignored: "superseded" });
  }

  const outcome = body.ok && body.result
    ? await saveOcrResult(supabase, receipt, body.result)
    : await markFailed(supabase, receipt.id, body.error ?? "The receipt reader couldn't read this photo.");

  // tell the household it's ready (or that it failed): reading can take minutes on the free
  // server, so people have usually left the app by now
  const [{ data: fresh }, { data: list }] = await Promise.all([
    supabase.from("receipts").select("*").eq("id", receipt.id).maybeSingle<Receipt>(),
    receipt.list_id
      ? supabase.from("lists").select("title").eq("id", receipt.list_id).maybeSingle<{ title: string }>()
      : Promise.resolve({ data: null }),
  ]);
  const notified = await notifyHousehold(supabase, receipt.household_id,
    receiptMessage(fresh ?? receipt, outcome.ok ? { ok: true, lines: outcome.lines } : { ok: false }, list?.title ?? null),
    { kind: "receipts" });
  return NextResponse.json({ ...outcome, notified });
}
