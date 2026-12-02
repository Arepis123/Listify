// Run: npx tsx src/lib/receipt-lines.test.ts
import assert from "node:assert/strict";
import { mergeDuplicateLines } from "./receipt-lines";

const L = (raw_name: string, line_total: number, extra: Partial<{ quantity: number; unit_price: number | null; is_discount: boolean; unit: "kg" | null }> = {}) =>
  ({ raw_name, line_total, quantity: 1, unit_price: null, is_discount: false, ...extra });

// same item scanned three times, not next to each other
let out = mergeDuplicateLines([
  L("MILO 1KG", 6.98), L("ROTI GARDENIA", 4.2), L("MILO 1KG", 6.98), L("MILO  1KG", 6.98),
]);
assert.deepEqual(out.map((l) => [l.raw_name, l.quantity, l.unit_price, l.line_total]), [
  ["MILO 1KG", 3, 6.98, 20.94],
  ["ROTI GARDENIA", 1, null, 4.2],
]);

// "2 X 7.49" line and a single scan of the same thing merge too
out = mergeDuplicateLines([L("DUTCH LADY 1L", 14.98, { quantity: 2, unit_price: 7.49 }), L("DUTCH LADY 1L", 7.49)]);
assert.deepEqual(out.map((l) => [l.quantity, l.unit_price, l.line_total]), [[3, 7.49, 22.47]]);

// same name, different price: kept apart
out = mergeDuplicateLines([L("APPLE FUJI", 2.5), L("APPLE FUJI", 1.99)]);
assert.equal(out.length, 2);

// discounts are never merged
out = mergeDuplicateLines([L("MAGGI", 5.8), L("PROMO DISC", -1, { is_discount: true }), L("MAGGI", 5.8), L("PROMO DISC", -1, { is_discount: true })]);
assert.deepEqual(out.map((l) => [l.raw_name, l.quantity, l.line_total]), [["MAGGI", 2, 11.6], ["PROMO DISC", 1, -1], ["PROMO DISC", 1, -1]]);

// weighed items at the same per-kg price add up their weight
out = mergeDuplicateLines([L("BANANA", 3.67, { quantity: 0.532, unit_price: 6.9, unit: "kg" }), L("BANANA", 4.14, { quantity: 0.6, unit_price: 6.9, unit: "kg" })]);
assert.deepEqual(out.map((l) => [l.quantity, l.unit_price, l.line_total]), [[1.132, 6.9, 7.81]]);

// a weighed bag and a pre-packed one at the same price are different things
out = mergeDuplicateLines([L("BAWANG MERAH", 5.99, { quantity: 1, unit_price: 5.99, unit: "kg" }), L("BAWANG MERAH", 5.99)]);
assert.equal(out.length, 2);

// input is not modified
const input = [L("X", 1), L("X", 1)];
mergeDuplicateLines(input);
assert.equal(input[0].quantity, 1);

// OCR dropped a space / read a hyphen in one copy
out = mergeDuplicateLines([L("CAP LILI F", 2.4), L("CAPLILI F", 2.4), L("CAP-LILI F", 2.4)]);
assert.deepEqual(out.map((l) => [l.raw_name, l.quantity, l.line_total]), [["CAP LILI F", 3, 7.2]]);

console.log("receipt-lines ok");
