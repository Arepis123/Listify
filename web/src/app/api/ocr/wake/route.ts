import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ocrConfig } from "@/lib/ocr";

export const dynamic = "force-dynamic";

/**
 * Free Hugging Face Spaces sleep when idle. The receipt screen polls this
 * until the OCR container answers, so the actual scan never hits a cold start.
 */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  try {
    const { url } = ocrConfig();
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    return NextResponse.json({ ready: res.ok });
  } catch {
    return NextResponse.json({ ready: false });
  }
}
