// Run: npx tsx src/lib/push-message.test.ts
import assert from "node:assert/strict";
import { listMessage, receiptMessage } from "./push-message";

const r = { id: "0b5c1d2e-aaaa-bbbb-cccc-1234567890ab", list_id: "11111111-2222-3333-4444-555555555555", store_name: "Lotus's", total: 82.49 };

let m = receiptMessage(r, { ok: true, lines: 15 }, "Weekly groceries");
assert.equal(m.title, "Receipt ready to review");
assert.match(m.body, /^Weekly groceries · Lotus's · 15 items · RM\s?82\.49$/);
assert.equal(m.url, "/lists/11111111-2222-3333-4444-555555555555/receipt");
assert.equal(m.tag, `receipt-${r.id}`);

// missing pieces are left out, singular item
m = receiptMessage({ ...r, store_name: "  ", total: null }, { ok: true, lines: 1 }, null);
assert.equal(m.body, "1 item");

// failure
m = receiptMessage(r, { ok: false }, "Weekly groceries");
assert.equal(m.title, "Couldn't read the receipt");
assert.equal(m.body, "Weekly groceries: tap to try again or take a clearer photo.");

// a receipt without a list opens the home page
assert.equal(receiptMessage({ ...r, list_id: null }, { ok: false }, null).url, "/");

// household list activity: one message per batch, tagged per list
const L = { id: "11111111-2222-3333-4444-555555555555", title: "Weekly groceries" };
let lm = listMessage(L, "Hafiz", { added: ["Eggs", "Bread", "Milk", "Apples"], edited: [], removed: [] })!;
assert.equal(lm.title, "Weekly groceries");
assert.equal(lm.body, "Hafiz added Eggs, Bread and 2 more");
assert.equal(lm.url, `/lists/${L.id}`);
assert.equal(lm.tag, `list-${L.id}`);
lm = listMessage(L, "Aina", { added: ["Eggs"], edited: ["Milk"], removed: ["Bread", "Sugar"] })!;
assert.equal(lm.body, "Aina added Eggs, changed Milk, removed Bread and Sugar");
lm = listMessage(L, "Hafiz", { created: true, added: ["Eggs", "Bread"], edited: [], removed: [] })!;
assert.equal(lm.body, "Hafiz started a new list: Eggs and Bread");
assert.equal(listMessage(L, "", { added: ["Eggs"], edited: [], removed: [] })!.body, "Someone added Eggs");
assert.equal(listMessage(L, "Hafiz", { added: [], edited: [], removed: [] }), null); // nothing to say

console.log("push message tests passed");
