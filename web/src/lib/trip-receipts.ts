// A trip can have several receipts (paid in two goes, or at two counters). Each is read and
// confirmed on its own; these say where the trip as a whole is at.
import type { Receipt, ReceiptLine } from "./types";

type State = Pick<Receipt, "status" | "storage_path">;

/** A row whose photo never finished uploading isn't a receipt yet. */
export function isScanned(r: State): boolean {
  return r.status !== "uploaded" || !!r.storage_path;
}

/** Sent, but not confirmed yet. */
export function isWaiting(r: State): boolean {
  return isScanned(r) && r.status !== "confirmed";
}

/** What there is to do, most useful first: check one, fix one, wait for one, look at one. */
const ORDER: Receipt["status"][] = ["review", "failed", "uploaded", "processing", "confirmed"];

/** The receipt to open first, from oldest to newest within the same state. */
export function nextReceipt<T extends State>(receipts: T[]): T | null {
  const scanned = receipts.filter(isScanned);
  for (const s of ORDER) {
    const hit = scanned.find((r) => r.status === s);
    if (hit) return hit;
  }
  return null;
}

/** The trip's receipt button. */
export function receiptButton(receipts: State[]): string {
  const several = receipts.filter(isScanned).length > 1;
  switch (nextReceipt(receipts)?.status) {
    case undefined: return "Scan receipt";
    case "confirmed": return several ? "View receipts" : "View receipt";
    case "processing": return `Reading receipt${several ? "s" : ""}… (tap to check)`;
    case "review": return "Receipt ready — review it";
    default: return "Continue receipt";
  }
}

/** Is it the same piece of paper, added twice? The same total for the same prices. */
export function sameReceipt(a: { total: number | null; lines: Pick<ReceiptLine, "line_total">[] },
  b: { total: number | null; lines: Pick<ReceiptLine, "line_total">[] }): boolean {
  const prices = (r: typeof a) => r.lines.map((l) => Number(l.line_total).toFixed(2)).sort().join(" ");
  return a.lines.length > 0 && Number(a.total ?? 0) === Number(b.total ?? 0) && prices(a) === prices(b);
}
