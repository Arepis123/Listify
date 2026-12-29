// Run: npx tsx src/lib/push-message.test.ts
import assert from "node:assert/strict";
import { budgetMessage, exportMessage, listMessage, receiptMessage, updateMessage } from "./push-message";

const r = { id: "0b5c1d2e-aaaa-bbbb-cccc-1234567890ab", list_id: "11111111-2222-3333-4444-555555555555", store_name: "Lotus's", total: 82.49 };

let m = receiptMessage(r, { ok: true, lines: 15 }, "Weekly groceries");
assert.equal(m.title, "Receipt ready to review");
assert.match(m.body, /^Weekly groceries · Lotus's · 15 items · RM\s?82\.49$/);
assert.equal(m.url, `/lists/11111111-2222-3333-4444-555555555555/receipt?r=${r.id}`); // the trip may have several
assert.equal(m.tag, `receipt-${r.id}`);

// missing pieces are left out, singular item
m = receiptMessage({ ...r, store_name: "  ", total: null }, { ok: true, lines: 1 }, null);
assert.equal(m.body, "1 item");

// failure
m = receiptMessage(r, { ok: false }, "Weekly groceries");
assert.equal(m.title, "Couldn't read the receipt");
assert.equal(m.body, "Weekly groceries: tap to try again or take a clearer photo.");

// something new in the app
assert.deepEqual(updateMessage({ date: "2026-12-29", summary: "Monthly budget and more" }),
  { title: "What's new in Listify", body: "Monthly budget and more", url: "/settings/guide/whats-new", tag: "update-2026-12-29" });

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

// budget: nearly used, used up, over; the push names the household, the in-app text doesn't
const H = { id: "f9f767c8-3118-48fa-8267-38b0e950f07a", name: "Sri Cempaka" };
const B = { month: "2026-12", budget: 800, daysLeft: "3 days to go" };
const plain = (t: string) => t.replace(/\u00a0/g, " ");
let bm = budgetMessage(H, { ...B, spent: 680 });
assert.equal(bm.push.title, "Close to December's budget");
assert.equal(plain(bm.own), "RM 120.00 left of RM 800, 3 days to go.");
assert.equal(plain(bm.push.body), "Sri Cempaka: RM 120.00 left of RM 800, 3 days to go.");
assert.equal(bm.push.url, "/spending");
bm = budgetMessage(H, { ...B, spent: 845.5 });
assert.equal(bm.push.title, "Over December's budget");
assert.equal(plain(bm.own), "RM 845.50 spent, RM 45.50 over RM 800.");
bm = budgetMessage(H, { ...B, spent: 800 });
assert.equal(bm.push.title, "December's budget is used up");

assert.deepEqual(exportMessage({ id: "e1", period: "2026-12" }, "Rumah", true),
  { title: "Your spreadsheet is ready", body: "Rumah · December 2026", url: "/settings/export", tag: "export-e1" });
assert.equal(exportMessage({ id: "e1", period: "all" }, "Rumah", false).body, "Rumah · Everything. Tap to try again.");

console.log("push message tests passed");
