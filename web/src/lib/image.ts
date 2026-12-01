/**
 * Shrink a phone photo before upload: keeps receipts legible for OCR while
 * using ~150-350 KB of storage instead of 3-8 MB.
 * JPEG is used because iOS Safari cannot encode WebP from a canvas.
 */
export async function compressReceipt(file: File, maxWidth = 1400, maxHeight = 3200): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  // grayscale: smaller file, and colour carries no information on a receipt
  ctx.filter = "grayscale(1) contrast(1.1)";
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.8));
  if (!blob) throw new Error("Could not compress image");
  return blob;
}
