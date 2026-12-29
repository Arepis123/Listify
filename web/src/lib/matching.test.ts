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

// lines not on the list: named after a confident household name, else the receipt text
{
  const known = ["Bawang merah", "Bananas", "Milo 1kg", "Eggs (30)", "Diapers"];
  const r = matchLines({
    lines: ["BAWANG MER", "PISANG CAV", "LOTUSS CHO", "TELUR GRED A 30S", "PROMO DISC"].map((raw_name, i) => ({ raw_name, is_discount: i === 4 })),
    items: [], aliases: new Map(), known,
  });
  const names = r.map((x) => x.item_name);
  if (JSON.stringify(names) !== JSON.stringify(["Bawang merah", "Bananas", "Lotuss Cho", "Eggs (30)", "Promo Disc"])) throw new Error("name guess: " + names);
  // a learned alias still wins
  const a = matchLines({ lines: [{ raw_name: "PISANG CAV", is_discount: false }], items: [], aliases: new Map([["pisang cav", "Pisang Cavendish"]]), known });
  if (a[0].item_name !== "Pisang Cavendish") throw new Error("alias should win");
  console.log("name guess ok");
}

// two receipts for one trip: what the first one already has is only matched again by the same product
const second = matchLines({
  lines: [{ raw_name: "GOODDAY CHOC MILK 1L", is_discount: false }, { raw_name: "MILO 1KG", is_discount: false }, { raw_name: "ROTI", is_discount: false }],
  items: [
    { id: "milk", name: "Milk", boughtAs: [receiptKey("DUTCH LADY FULL CRM 1L")] },
    { id: "choc", name: "Milo", boughtAs: [receiptKey("MILO  1KG")] }, { id: "bread", name: "Bread", boughtAs: [] },
  ], aliases: new Map(),
});
assert.deepEqual(second.map((m) => m.matched_item_id), [null, "choc", "bread"]);

// a receipt that prints the old name still finds the item it was merged into
const merged = matchLines({
  lines: [{ raw_name: "AYDAN GOLD 900G", is_discount: false }, { raw_name: "ROTI", is_discount: false }],
  items: [{ id: "bread", name: "Bread" }, { id: "formula", name: "Susu formula", aka: ["Susu aydan", "Aydan"] }], aliases: new Map(),
});
assert.deepEqual(merged.map((m) => [m.matched_item_id, m.item_name]), [["formula", "Susu formula"], ["bread", "Bread"]]);
