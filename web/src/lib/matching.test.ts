// Run: npx tsx src/lib/matching.test.ts
import assert from "node:assert/strict";
import { matchLines, receiptKey, score } from "./matching";

const items = [
  { id: "milk", name: "Full cream milk" },
  { id: "bread", name: "Bread" },
  { id: "eggs", name: "Eggs" },
  { id: "detergent", name: "Detergent" },
  { id: "rice", name: "Beras 5kg" },
];
const lines = [
  { raw_name: "GARDENIA ORIGINAL 400G", is_discount: false },
  { raw_name: "DUTCH LADY FULL CRM 1L", is_discount: false },
  { raw_name: "TELUR GRED A 30S", is_discount: false },
  { raw_name: "PROMO DISC", is_discount: true },
  { raw_name: "DYNAMO DETERGENT 2.7KG", is_discount: false },
  { raw_name: "SAJI RICE 5KG", is_discount: false },
  { raw_name: "KITKAT 4F", is_discount: false },
];
const aliases = new Map([[receiptKey("GARDENIA ORIGINAL 400G"), "Bread"]]);
// no alias: brand dictionary + glued OCR words
const r2 = matchLines({
  lines: [{ raw_name: "GARDENIA ORIGINAL 400G", is_discount: false }, { raw_name: "TELURGRED A 30S", is_discount: false }],
  items, aliases: new Map(),
});
assert.deepEqual(r2.map((x) => x.matched_item_id), ["bread", "eggs"], JSON.stringify(r2));

const r = matchLines({ lines, items, aliases });
const got = r.map((x) => x.matched_item_id);
assert.deepEqual(got, ["bread", "milk", "eggs", null, "detergent", "rice", null], JSON.stringify(r, null, 1));
assert.equal(r[6].item_name, "Kitkat 4f");
assert.ok(score("Milo", "DUTCH LADY FULL CRM 1L") < 0.5);
console.log("matching ok", r.map((x) => `${x.item_name}:${x.match_score}`).join(", "));
