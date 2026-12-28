import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { imageUrlForOcr, ocrCallbackUrl, ocrConfig } from "@/lib/ocr";
import { markFailed } from "@/lib/receipt-ocr";
import { photoLinks } from "@/lib/photos";
import type { Receipt } from "@/lib/types";

export const dynamic = "force-dynamic";
// Only hands the photo to the OCR service; reading happens in the background (see /api/ocr/result).
export const maxDuration = 60;

export async function POST(req: Request, ctx: RouteContext<"/api/receipts/[id]/scan">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // RLS guarantees the caller belongs to this receipt's household
  const { data: receipt } = await supabase.from("receipts").select("*").eq("id", id).maybeSingle<Receipt>();
  if (!receipt) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!receipt.storage_path) return NextResponse.json({ error: "no image uploaded" }, { status: 400 });
  if (receipt.status === "confirmed") return NextResponse.json({ error: "already confirmed" }, { status: 409 });

  // long-lived links: on a free server the receipt may wait in a queue for a while. A long
  // receipt photographed in parts sends every part, top to bottom, to be read as one.
  const paths = [receipt.storage_path, ...(receipt.extra_paths ?? [])];
  const urls = (await photoLinks(supabase, paths, 3 * 60 * 60)).filter((u): u is string => !!u);
  if (urls.length !== paths.length) {
    const r = await markFailed(supabase, id, "Could not read image: a photo is missing");
    return NextResponse.json(r, { status: 502 });
  }

  // identifies this attempt: a result from an older, superseded photo is ignored
  const queuedAt = new Date().toISOString();
  // marked before handing over: a fast reader can send its result back almost immediately
  await supabase.from("receipts").update({ status: "processing", error: null, ocr_queued_at: queuedAt }).eq("id", id);
  // if handing over fails, the photo stays uploaded and can simply be sent again
  const notQueued = () => supabase.from("receipts").update({ status: "uploaded", ocr_queued_at: null }).eq("id", id);
  try {
    const { url, key } = ocrConfig();
    // a sleeping free server is woken by this request and answers once it's up (~1 min)
    const res = await fetch(`${url}/jobs`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        receipt_id: id,
        image_url: imageUrlForOcr(urls[0]),
        image_urls: urls.map(imageUrlForOcr),
        callback_url: `${ocrCallbackUrl(req.url)}?attempt=${encodeURIComponent(queuedAt)}`,
      }),
      signal: AbortSignal.timeout(55_000),
      cache: "no-store",
    });
    // Render refusing to wake a sleeping service (too many wake-ups): not the photo's fault
    if (res.status === 429) {
      await notQueued();
      return NextResponse.json({ error: "The receipt reader is still waking up. Try again in a minute.", waking: true }, { status: 503 });
    }
    if (!res.ok) {
      const r = await markFailed(supabase, id, `OCR service error (${res.status}): ${(await res.text()).slice(0, 200)}`);
      return NextResponse.json(r, { status: 502 });
    }
    const { ahead } = (await res.json()) as { ahead?: number };
    return NextResponse.json({ ok: true, queued: true, ahead: ahead ?? 0 }, { status: 202 });
  } catch (e) {
    // not marked failed: the photo is safe, the user (or the next visit) can simply retry
    await notQueued();
    const waking = e instanceof Error && e.name === "TimeoutError";
    return NextResponse.json({
      error: waking
        ? "The receipt reader is still waking up. Try again in a minute."
        : `Could not reach the receipt reader: ${e instanceof Error ? e.message : e}`,
      waking,
    }, { status: 503 });
  }
}
