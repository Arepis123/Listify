// Run: npx tsx src/lib/item-names.test.ts
import assert from "node:assert/strict";
import { itemKey, knownNames, singular, splitAmount, suggest } from "./item-names";

// singular / plural treated alike
for (const [a, b] of [["apples", "apple"], ["tomatoes", "tomato"], ["potatoes", "potato"], ["berries", "berry"],
  ["peaches", "peach"], ["boxes", "box"], ["eggs", "egg"], ["onions", "onion"], ["dishes", "dish"]]) {
  assert.equal(singular(a), b, a);
}
// words that only end in s are left alone
for (const w of ["glass", "hummus", "manis", "gas", "bus", "kiwis"]) assert.equal(singular(w), w, w);
assert.equal(itemKey("Apples"), itemKey("apple "));
assert.equal(itemKey("Tomatoes"), itemKey("TOMATO"));
assert.equal(itemKey("Eggs (30)"), "egg 30");
assert.equal(itemKey("Kicap manis"), "kicap manis");
assert.notEqual(itemKey("牛奶"), itemKey("鸡蛋"));
assert.equal(itemKey("  "), "");
assert.notEqual(itemKey("Kimball Tomato Sauce"), itemKey("Life Tomato Sauce"));

assert.deepEqual(splitAmount("2 appl"), { prefix: "2 ", name: "appl" });
assert.deepEqual(splitAmount("1.5 kg bawang"), { prefix: "1.5 kg ", name: "bawang" });
assert.deepEqual(splitAmount("apples"), { prefix: "", name: "apples" });

// one entry per item, the spelling used most
const known = knownNames([
  "Apples", "Apples", "apple", "Kimball Tomato Sauce 325g", "Life Tomato Sauce 340g", "Tomatoes",
  "Bawang merah", "Bawang putih", "Gardenia bread", "Eggs (30)", "Eggs (30)", "Eggs (30)",
]);
assert.equal(known.find((k) => itemKey(k.name) === "apple")?.name, "Apples");
assert.equal(known.find((k) => itemKey(k.name) === "apple")?.count, 3);
assert.deepEqual(known.slice(0, 2).map((k) => [k.name, k.count]), [["Apples", 3], ["Eggs (30)", 3]]); // most used first, ties A-Z

const names = (typed: string, onList = new Set<string>()) => suggest(typed, known, onList).map((s) => s.name);
assert.deepEqual(names("appl"), ["Apples"]);
assert.deepEqual(names("apple"), ["Apples"]); // the singular typed: suggest the name already used
assert.deepEqual(names("2 apple"), ["Apples"]); // the amount doesn't get in the way
assert.deepEqual(names("Apples"), []); // exactly what's typed: nothing to add
assert.deepEqual(names("epal"), ["Apples"]); // Malay
assert.deepEqual(names("sauce"), ["Kimball Tomato Sauce 325g", "Life Tomato Sauce 340g"]);
assert.deepEqual(names("tom"), ["Tomatoes", "Kimball Tomato Sauce 325g", "Life Tomato Sauce 340g"]); // starts-with first
assert.deepEqual(names("bawang m"), ["Bawang merah"]); // every word must match
assert.deepEqual(names("a"), []); // too short to be useful
assert.deepEqual(names("xyz"), []);
assert.deepEqual(names("telur"), ["Eggs (30)"]); // Malay -> English
// already on the list is marked
assert.deepEqual(suggest("appl", known, new Set(["apple"])), [{ name: "Apples", onList: true }]);
assert.ok(suggest("e", known, new Set()).length === 0);
assert.ok(suggest("eggs", knownNames(Array(10).fill("Eggs")), new Set(), 5).length === 0);

console.log("item-names tests passed");
