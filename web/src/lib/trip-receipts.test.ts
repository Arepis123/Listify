// Run: npx tsx src/lib/trip-receipts.test.ts
import assert from "node:assert/strict";
import { isWaiting, nextReceipt, receiptButton, sameReceipt } from "./trip-receipts";
import type { ReceiptStatus } from "./types";

const r = (status: ReceiptStatus, id = status as string, storage_path: string | null = "photo.jpg") => ({ id, status, storage_path });
const unsent = r("uploaded", "unsent", null); // its photo never finished uploading

// what's left to do comes first, whichever receipt it is
assert.equal(nextReceipt([]), null);
assert.equal(nextReceipt([unsent]), null);
assert.equal(nextReceipt([r("confirmed"), r("processing"), r("review")])?.id, "review");
assert.equal(nextReceipt([r("processing"), r("failed")])?.id, "failed");
assert.equal(nextReceipt([r("confirmed", "a"), r("confirmed", "b")])?.id, "a");
assert.equal(nextReceipt([unsent, r("confirmed")])?.id, "confirmed");

assert.equal(receiptButton([]), "Scan receipt");
assert.equal(receiptButton([unsent]), "Scan receipt");
assert.equal(receiptButton([r("confirmed")]), "View receipt");
assert.equal(receiptButton([r("confirmed"), unsent]), "View receipt");
assert.equal(receiptButton([r("confirmed"), r("confirmed")]), "View receipts");
assert.equal(receiptButton([r("confirmed"), r("review")]), "Receipt ready — review it");
assert.equal(receiptButton([r("processing")]), "Reading receipt… (tap to check)");
assert.equal(receiptButton([r("processing"), r("processing")]), "Reading receipts… (tap to check)");
assert.equal(receiptButton([r("uploaded")]), "Continue receipt");

assert.deepEqual([r("review"), r("confirmed"), r("failed"), unsent].map(isWaiting), [true, false, true, false]);

// photographed twice: the same prices in any order, but not merely the same total
const slip = (total: number | null, ...prices: number[]) => ({ total, lines: prices.map((line_total) => ({ line_total })) });
assert.ok(sameReceipt(slip(20.1, 12.5, 7.6), slip(20.1, 7.6, 12.5)));
assert.ok(!sameReceipt(slip(20.1, 12.5, 7.6), slip(20.1, 10.1, 10)));
assert.ok(!sameReceipt(slip(20.1, 12.5, 7.6), slip(77.35, 12.5, 7.6)));
assert.ok(!sameReceipt(slip(null), slip(null)));

console.log("trip-receipts: ok");
