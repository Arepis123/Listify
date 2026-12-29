// Run: npx tsx src/lib/spending.test.ts
import assert from "node:assert/strict";
import {
  ADJUSTMENT, UNKNOWN_STORE, addMonths, biggestCategory, fromExpense, isMonth, localDate, monthlyTotals, receiptRows, summariseMonth, type SpendLine, type SpendReceipt,
} from "./spending";

const line = (name: string, line_total: number, category_id: string | null, extra: Partial<SpendLine> = {}): SpendLine =>
  ({ item_name: name, raw_name: name.toUpperCase(), line_total, is_discount: false, excluded: false,
    list_items: category_id === undefined ? null : { category_id }, ...extra });

const receipt = (id: string, extra: Partial<SpendReceipt>): SpendReceipt => ({
  id, list_id: "l1", total: null, store_name: null, purchased_at: null, confirmed_at: null,
  lists: { title: "Weekly", store_name: null }, receipt_lines: [], ...extra,
});

const cats = new Map([["dairy", "Dairy & Chilled"], ["meat", "Meat & Seafood"]]);

// months
assert.equal(addMonths("2026-01", -1), "2025-12");
assert.equal(addMonths("2026-12", 1), "2027-01");
assert.ok(isMonth("2026-12") && !isMonth("2026-13") && !isMonth("x"));
// confirmed late evening UTC on 30 Nov = 1 Dec in Malaysia
assert.equal(localDate("2026-11-30T17:30:00Z"), "2026-12-01");

const receipts = [
  receipt("a", {
    total: 30, store_name: "Lotus's", purchased_at: "2026-12-01",
    receipt_lines: [
      line("Milk", 10, "dairy"), line("Milk", 8, "dairy"), line("Chicken", 15, "meat"),
      line("Promo", -2, null, { is_discount: true }),
      line("junk", 99, null, { excluded: true }),
    ],
  }),
  // no printed total: the included lines are what it cost; no category -> uncategorised
  receipt("b", { store_name: "lotus's ", purchased_at: "2026-12-05", receipt_lines: [line("Bread", 4.5, null)] }),
  // no purchase date: confirmed_at (Malaysian time) decides the month
  receipt("c", { total: 7, confirmed_at: "2026-11-30T17:30:00Z", lists: { title: "x", store_name: null },
    receipt_lines: [line("Eggs", 7, "unknown-cat")] }),
  receipt("d", { total: 50, purchased_at: "2026-11-20", receipt_lines: [line("Beef", 50, "meat")] }),
];

const totals = monthlyTotals(receipts);
assert.equal(totals.get("2026-12"), 41.5);
assert.equal(totals.get("2026-11"), 50);

const dec = summariseMonth(receipts, "2026-12", cats, "Other");
assert.equal(dec.total, 41.5);
assert.deepEqual(dec.receipts.map((r) => r.id), ["b", "a", "c"]); // newest first
assert.deepEqual(dec.categories.map((c) => [c.name, c.amount]), [
  ["Dairy & Chilled", 18], ["Meat & Seafood", 15], ["Other", 11.5], ["Discounts & adjustments", -3],
]);
// categories (incl. the adjustment row) add up to what was paid
assert.equal(dec.categories.reduce((s, c) => s + c.amount, 0), dec.total);
assert.equal(dec.categories.at(-1)!.key, ADJUSTMENT);
// same item bought twice is one row
assert.deepEqual(dec.categories[0].items, [{ name: "Milk", amount: 18, count: 2 }]);
// store names grouped case/space-insensitively; missing store named
assert.deepEqual(dec.stores.map((s) => [s.name, s.amount]), [["Lotus's", 34.5], [UNKNOWN_STORE, 7]]);

// empty month
assert.deepEqual(summariseMonth(receipts, "2026-10", cats, "Other").categories, []);
// spending without a receipt counts in the month, its category and its place
{
  const e = fromExpense({ id: "e", amount: 35, place: "Pasar malam", spent_on: "2026-12-12", category_id: "meat" });
  const loose = fromExpense({ id: "f", amount: 5.5, place: "Kedai", spent_on: "2026-12-31", category_id: null });
  assert.equal(monthlyTotals([e, loose]).get("2026-12"), 40.5);
  const s = summariseMonth([e, loose], "2026-12", cats, "No category");
  assert.deepEqual(s.categories.map((c) => [c.name, c.amount]), [["Meat & Seafood", 35], ["No category", 5.5]]); // no adjustment row
  assert.deepEqual(s.stores.map((x) => x.name), ["Pasar malam", "Kedai"]);
}

// a trip with two receipts is one row; another day, store or trip isn't
{
  const row = (id: string, list_id: string | null, total: number, date = "2026-12-29", store = "Econsave") =>
    receipt(id, { list_id, total, purchased_at: date, store_name: store });
  const s = summariseMonth([row("1", "t", 100.1), row("2", "t", 77.35), row("3", "t", 5, "2026-12-28"),
    row("4", "t", 6, "2026-12-29", "Lotus's"), row("5", "u", 7), row("6", null, 8), row("7", null, 9)], "2026-12", cats, "Other");
  const rows = receiptRows(s.receipts);
  assert.deepEqual(rows.map((r) => [r.id, r.amount, r.count]).sort(), [
    ["1", 177.45, 2], ["3", 5, 1], ["4", 6, 1], ["5", 7, 1], ["6", 8, 1], ["7", 9, 1]]);
  assert.equal(rows.reduce((n, r) => n + r.amount, 0).toFixed(2), s.total.toFixed(2));
  assert.equal(s.receipts.find((r) => r.id === "1")!.amount, 100.1); // the month's own rows are untouched
}

// where most of a month went, only when that can be said
{
  const most = (...lines: SpendLine[]) => biggestCategory(summariseMonth(
    [receipt("a", { total: 200, purchased_at: "2026-12-01", receipt_lines: lines })], "2026-12", cats, "Other"));
  assert.deepEqual(most(line("Milk", 10, "dairy"), line("Beef", 50, "meat")), { name: "Meat & Seafood", amount: 50 });
  assert.equal(most(line("Milk", 10, "dairy"), line("Soap", 50, null)), null); // most of it has no category
  assert.equal(most(line("Beef", 50, "meat")), null); // the only one (RM 150 not on the lines isn't a category)
  assert.equal(most(), null);
}

console.log("spending tests passed");
