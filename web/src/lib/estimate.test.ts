// Run: npx tsx src/lib/estimate.test.ts
import assert from "node:assert/strict";
import { type PastItem, estimateList, priceBook } from "./estimate";

const past = (name: string, quantity: number, unit: string | null, line_total: number, store: string | null = "Lotus's"): PastItem =>
  ({ name, quantity, unit, line_total, store });
const item = (name: string, quantity = 1, unit: string | null = null) => ({ name, quantity, unit });

const history = [ // newest first
  past("Milk", 2, null, 15, "AEON"),
  past("Milk", 1, null, 7, "Lotus's"),
  past("Bawang merah", 0.5, "kg", 3),
  past("Eggs", 30, "pcs", 12),
  past("Chicken", 1, "kg", 11),
  past("Tomatoes", 3, null, 4.2),
  past("Free gift", 1, null, 0),
];

// the newest price, times the amount
let book = priceBook(history, null);
assert.deepEqual(estimateList([item("Milk", 2)], book), { total: 15, priced: 1, unpriced: [] });
// planned for a store: its own last price
book = priceBook(history, "LOTUS'S");
assert.equal(estimateList([item("Milk", 2)], book).total, 14);
// a store without a price for it falls back to the newest anywhere
assert.equal(estimateList([item("Milk", 2)], priceBook(history, "Mydin")).total, 15);

// units: g from kg, pcs = no unit, singular = plural
assert.equal(estimateList([item("Bawang merah", 250, "g")], book).total, 1.5);
assert.equal(estimateList([item("Egg", 10)], book).total, 4);
assert.equal(estimateList([item("Tomato", 6)], book).total, 8.4);
// another kind of unit can't be converted: what it cost last time, not 2 × RM 11 a kg
assert.equal(estimateList([item("Chicken", 2)], book).total, 11);

// never bought, or only ever free: counted apart (and "constructor" isn't an item with a price)
assert.deepEqual(estimateList([item("Milk"), item("Durian"), item("Free gift"), item("constructor")], book),
  { total: 7, priced: 1, unpriced: ["Durian", "Free gift", "constructor"] });
assert.deepEqual(estimateList([], book), { total: 0, priced: 0, unpriced: [] });

console.log("estimate: ok");
