import "server-only";

export function ocrConfig() {
  const url = process.env.OCR_SERVICE_URL?.replace(/\/$/, "");
  const key = process.env.OCR_API_KEY;
  if (!url || !key) throw new Error("OCR_SERVICE_URL and OCR_API_KEY must be set");
  return { url, key };
}

/**
 * Local development: the OCR container can't reach the host's 127.0.0.1, so
 * OCR_IMAGE_ORIGIN (e.g. http://host.docker.internal:54321) replaces the origin
 * of the signed URL. Unset in production.
 */
export function imageUrlForOcr(signedUrl: string): string {
  const origin = process.env.OCR_IMAGE_ORIGIN;
  if (!origin) return signedUrl;
  const u = new URL(signedUrl);
  // only local Supabase links need it; R2 links are reachable as they are
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null;
  if (supabase && u.host !== supabase.host) return signedUrl;
  return origin.replace(/\/$/, "") + u.pathname + u.search;
}

/** Where the OCR service sends finished results. Production: this app's public URL (set
 *  OCR_CALLBACK_ORIGIN to the production domain so preview URLs aren't used); local dev:
 *  http://host.docker.internal:<port> so the container can reach the Mac. */
export function ocrCallbackUrl(requestUrl: string): string {
  const origin = (process.env.OCR_CALLBACK_ORIGIN || new URL(requestUrl).origin).replace(/\/$/, "");
  return `${origin}/api/ocr/result`;
}

/** A receipt still "processing" after this long has most likely been lost by the OCR server. */
export const OCR_STUCK_AFTER_MS = 30 * 60 * 1000;
