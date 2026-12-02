// Run: npx tsx src/lib/categories.test.ts
import assert from "node:assert/strict";
import { guessCategory } from "./categories";

const cases: [string, string][] = [
  ["Milk", "dairy"], ["Susu segar", "dairy"], ["Coconut milk", "pantry"], ["Santan kotak", "pantry"],
  ["Eggs", "dairy"], ["Telur gred A", "dairy"], ["Ayam", "meat"], ["Chicken breast", "meat"],
  ["Chicken nuggets", "frozen"], ["Ayam sosej", "frozen"], ["Ice cream", "frozen"], ["Rice", "pantry"],
  ["Beras wangi 5kg", "pantry"], ["Bread", "bakery"], ["Gardenia", "bakery"], ["Roti canai", "frozen"],
  ["Bananas", "produce"], ["Bawang merah", "produce"], ["Kangkung", "produce"], ["Sweet corn", "produce"],
  ["Milo", "drinks"], ["Mineral water", "drinks"], ["Kopi O", "drinks"], ["Maggi kari", "pantry"],
  ["Ikan bilis", "pantry"], ["Ikan kembung", "meat"], ["Udang", "meat"], ["Chicken stock", "pantry"],
  ["Dynamo detergent", "household"], ["Tisu dapur", "household"], ["Shampoo", "personal"],
  ["Ubat gigi", "personal"], ["Diapers", "baby"], ["Whiskas", "baby"], ["KitKat", "snacks"],
  ["Kerepek pisang", "snacks"], ["Butter", "dairy"], ["Candles", "household"], ["Something odd", "other"],
];
let bad = 0;
for (const [name, want] of cases) {
  const got = guessCategory(name);
  if (got !== want) { bad++; console.log(`✗ ${name}: got ${got}, want ${want}`); }
}
assert.equal(bad, 0);
console.log(`ok ${cases.length} category guesses`);
