import { receiptKey } from "./matching";
import type { OcrResult } from "./types";

type Line = OcrResult["lines"][number];

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Price of one unit: the printed unit price, or the line total spread over the quantity. */
function unitPriceOf(l: Line): number {
  return round(l.unit_price ?? l.line_total / (l.quantity || 1), 2);
}

/**
 * Cashiers often scan the same product several times, so it is printed as several identical lines
 * ("MILO 1KG 6.98" ×3). Combine lines with the same name *and* the same unit price into one,
 * adding up quantity (or weight) and total. The merged line keeps the position of its first occurrence.
 *
 * Not merged: discount lines (each one belongs to the item above it), and the same name at a
 * different price (e.g. one at promo price) — those stay separate so nothing is hidden.
 */
export function mergeDuplicateLines(lines: Line[]): Line[] {
  const out: Line[] = [];
  const byKey = new Map<string, number>(); // key -> index in out
  for (const l of lines) {
    if (l.is_discount || l.line_total <= 0) { out.push(l); continue; }
    // spaces ignored: OCR sometimes drops one ("CAPLILI F" vs "CAP LILI F")
    const key = `${receiptKey(l.raw_name).replace(/\s+/g, "")}|${unitPriceOf(l).toFixed(2)}|${l.unit ?? ""}`;
    const at = byKey.get(key);
    if (at === undefined) {
      byKey.set(key, out.length);
      out.push({ ...l });
      continue;
    }
    const m = out[at];
    m.quantity = round(m.quantity + l.quantity, 3);
    m.line_total = round(m.line_total + l.line_total, 2);
    m.unit_price = unitPriceOf(l); // now quantity > 1, so show the per-unit price
  }
  return out;
}
