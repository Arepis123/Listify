// Run: npx tsx src/lib/store-layouts.test.ts
import assert from "node:assert/strict";
import { orderForStore } from "./store-layouts";

const cats = ["meat", "veg", "dairy", "bakery", "drinks"].map((id) => ({ id }));
const ids = (cs: { id: string }[]) => cs.map((c) => c.id);

assert.deepEqual(ids(orderForStore(cats, null)), ["meat", "veg", "dairy", "bakery", "drinks"]); // default
assert.deepEqual(ids(orderForStore(cats, [])), ids(cats));
assert.deepEqual(ids(orderForStore(cats, ["veg", "bakery", "meat", "dairy", "drinks"])), ["veg", "bakery", "meat", "dairy", "drinks"]);
// a category the store's order doesn't mention (added later) follows, in the default order
assert.deepEqual(ids(orderForStore(cats, ["drinks", "veg"])), ["drinks", "veg", "meat", "dairy", "bakery"]);
// a deleted category in the store's order is ignored
assert.deepEqual(ids(orderForStore(cats, ["gone", "dairy"])), ["dairy", "meat", "veg", "bakery", "drinks"]);
console.log("store-layouts tests passed");
