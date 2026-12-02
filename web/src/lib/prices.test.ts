// Run: npx tsx src/lib/prices.test.ts
import assert from "node:assert/strict";
import { type PriceRow, summarisePrices } from "./prices";
import { formatWeight, parseWeight, perKg } from "./weight";

let n = 0;
const row = (item_name: string, line_total: number, extra: Partial<PriceRow> = {}): PriceRow => ({
  id: String(++n), item_name, raw_name: item_name.toUpperCase(), quantity: 1, unit_price: null, line_total,
  store_name: "Lotus's", purchased_at: "2026-11-01", unit: null, ...extra,
});

// weight typed from a price sticker
assert.equal(parseWeight("0.385"), 0.385);
assert.equal(parseWeight("0,385"), 0.385);
assert.equal(parseWeight("0.385 kg"), 0.385);
assert.equal(parseWeight("385g"), 0.385);
assert.equal(parseWeight("385 GM"), 0.385);
assert.equal(parseWeight(".5"), 0.5);
assert.equal(parseWeight(""), null);
assert.equal(parseWeight("0"), null);
assert.equal(parseWeight("abc"), null);
assert.equal(parseWeight("1.2.3"), null);
assert.equal(perKg(2.31, 0.385), 6);
assert.equal(formatWeight(0.385), "0.385 kg");
assert.equal(formatWeight("1.200"), "1.2 kg");

// per-item items: unchanged behaviour
{
  const [milk] = summarisePrices([
    row("Milk", 14.98, { quantity: 2, unit_price: 7.49 }),
    row("Milk", 6.99),
  ]);
  assert.equal(milk.weighed, false);
  assert.equal(milk.lastPrice, 7.49);
  assert.deepEqual([milk.min, milk.max, milk.count], [6.99, 7.49, 2]);
}

// weighed: compared per kg; a purchase without a weight counts but isn't in the per-kg range
{
  const [onion] = summarisePrices([
    row("Bawang merah", 2.3), // newest: no weight recorded
    row("Bawang merah", 2.31, { quantity: 0.385, unit_price: 5.99, unit: "kg" }),
    row("Bawang merah", 3.5, { quantity: 0.5, unit_price: 7.0, unit: "kg" }),
  ]);
  assert.equal(onion.weighed, true);
  assert.equal(onion.lastPrice, 5.99);
  assert.equal(onion.last.quantity, 0.385);
  assert.deepEqual([onion.min, onion.max, onion.count], [5.99, 7.0, 3]);
  assert.equal(onion.history.length, 3);
}

// grouping is case-insensitive and the most bought comes first
{
  const s = summarisePrices([row("Telur", 14.5), row("Roti", 4.2), row("telur", 14.9)]);
  assert.deepEqual(s.map((x) => [x.name, x.count]), [["Telur", 2], ["Roti", 1]]);
}

// "Apple" and "Apples" are one item: one entry, named as last bought
{
  const s = summarisePrices([row("Apple", 9.2), row("Apples", 8.5), row("apples", 8.9), row("Kimball Tomato Sauce", 4.29), row("Life Tomato Sauce", 3.89)]);
  assert.deepEqual(s.map((x) => [x.name, x.count]), [["Apple", 3], ["Kimball Tomato Sauce", 1], ["Life Tomato Sauce", 1]]);
}

console.log("prices: all tests passed");
