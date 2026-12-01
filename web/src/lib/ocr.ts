import "server-only";

export function ocrConfig() {
  const url = process.env.OCR_SERVICE_URL?.replace(/\/$/, "");
  const key = process.env.OCR_API_KEY;
  if (!url || !key) throw new Error("OCR_SERVICE_URL and OCR_API_KEY must be set");
  return { url, key };
}
