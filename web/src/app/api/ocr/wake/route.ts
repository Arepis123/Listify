import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ocrConfig } from "@/lib/ocr";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Free hosting (Render) sleeps when idle. The receipt screen calls this until the OCR container
 * answers, so the actual scan never hits a cold start.
 *
 * One call holds the request open until the server is up (a wake takes ~20 s to a minute or
 * more). Short, frequent checks don't work: each one is a fresh wake-up attempt, and Render
 * answers a sleeping service that gets too many of them with 429 (x-render-routing:
 * hibernate-rate-limited) instead of waking it. `limited` tells the screen to back off.
 */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  try {
    const { url } = ocrConfig();
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(50_000), cache: "no-store" });
    return NextResponse.json({ ready: res.ok, limited: res.status === 429 });
  } catch {
    return NextResponse.json({ ready: false, limited: false });
  }
}
