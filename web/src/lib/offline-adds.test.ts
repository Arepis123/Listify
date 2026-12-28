// Run: npx tsx src/lib/offline-adds.test.ts
import assert from "node:assert/strict";
import { changesText, loadAdds, saveAdds, withAdds } from "./offline-adds";
import { isNetworkFailure } from "./offline-ticks";
import type { ListItem } from "./types";

// Node has a navigator without onLine; phones always say
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k),
} });
const item = (id: string, name: string) => ({ id, name, checked: false }) as ListItem;

// kept per list, and nothing left behind once sent
saveAdds("L1", { a: item("a", "Milk"), b: item("b", "Eggs") });
assert.deepEqual(Object.keys(loadAdds("L1")), ["a", "b"]);
assert.deepEqual(loadAdds("L2"), {});
saveAdds("L1", {});
assert.equal(store.size, 0);
store.set("listify:adds:L3", "{broken");
assert.deepEqual(loadAdds("L3"), {});

// after the server's rows; this phone's copy of a row wins, and none shows twice
const rows = [item("x", "Bread"), item("a", "Milk")];
assert.deepEqual(withAdds(rows, { a: { ...item("a", "Milk"), checked: true }, b: item("b", "Eggs") }).map((i) => [i.id, i.checked]),
  [["x", false], ["a", true], ["b", false]]);
assert.equal(withAdds(rows, {}), rows);

assert.equal(changesText(1, 0), "1 new item");
assert.equal(changesText(0, 3), "3 ticks");
assert.equal(changesText(2, 1), "2 new items and 1 tick");
// kept to try again, or refused for good
for (const status of [0, 401, 429, 500, 540]) assert.equal(isNetworkFailure({ status, error: {} }), true, String(status));
for (const status of [400, 403, 404, 409]) assert.equal(isNetworkFailure({ status, error: {} }), false, String(status));
assert.equal(isNetworkFailure({ status: 200, error: null }), false);
console.log("offline-adds tests passed");
