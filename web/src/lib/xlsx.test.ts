// Run: npx tsx src/lib/xlsx.test.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportSheets } from "./export";
import { columnName, dateSerial, toXlsx } from "./xlsx";

assert.deepEqual([0, 25, 26, 51, 52, 702].map(columnName), ["A", "Z", "AA", "AZ", "BA", "AAA"]);
assert.equal(dateSerial("2026-12-28"), 46384);
assert.equal(dateSerial("1970-01-01"), 25569);
assert.equal(dateSerial("soon"), null);

const line = (item_name: string | null, raw_name: string, line_total: number, more = {}) => ({
  item_name, raw_name, line_total, quantity: 1, unit: null, unit_price: line_total, is_discount: false, excluded: false, list_items: null, ...more,
});
const sheets = exportSheets({
  receipts: [
    { id: "r1", list_id: "l1", total: 9.5, store_name: null, purchased_at: null, confirmed_at: "2026-12-05T17:00:00Z", // 6 Dec in Malaysia
      lists: { title: "Tom & \"Jerry\" <1>", store_name: "AEON" }, receipt_lines: [
        line("Milk", "MLK FC 1L", 10, { list_items: { category_id: "c1" } }), line(null, "DISC", -0.5, { is_discount: true }),
        line("Bag", "PLASTIC", 0.2, { excluded: true })] },
    { id: "r2", list_id: null, total: null, store_name: "Mydin", purchased_at: "2026-12-20", confirmed_at: null, lists: null,
      receipt_lines: [line("Ayam", "AYAM", 12.35, { quantity: "0.950", unit: "kg", unit_price: "13.00" })] },
  ],
  expenses: [{ id: "e1", amount: 35, place: "Pasar malam", spent_on: "2026-12-10", category_id: "c1" }],
  lists: [
    { title: "Old", status: "done", store_name: null, created_at: "2026-11-01T00:00:00Z", completed_at: "2026-11-30T17:00:00Z", list_items: [] },
    { title: "New", status: "planning", store_name: "AEON", created_at: "2026-12-28T00:00:00Z", completed_at: null, list_items: [
      { name: "=1+1", quantity: 2, unit: null, note: "blue 牛奶 \u0001 packet", category_id: null, checked: false, line_total: null, position: 1 }] },
  ],
}, new Map([["c1", "Dairy"]]));
assert.deepEqual(sheets[0].rows, [
  ["2026-12-20", "Mydin", 12.35, "Yes", null, null],
  ["2026-12-10", "Pasar malam", 35, "No", "Dairy", null],
  ["2026-12-06", "AEON", 9.5, "Yes", null, 'Tom & "Jerry" <1>'],
]);
assert.deepEqual(sheets[1].rows.map((r) => [r[2], r[3], r[4], r[5], r[7]]),
  [["Ayam", "No category", 0.95, "kg", 12.35], ["Milk", "Dairy", 1, null, 10], ["DISC", "Discount", 1, null, -0.5]]);
assert.deepEqual(sheets[2].rows.map((r) => [r[0], r[1], r[4] ?? null]), [["2026-12-28", "New", "=1+1"], ["2026-12-01", "Old", null]]);
for (const s of sheets) for (const r of s.rows) assert.ok(r.length <= s.columns.length);

// a real zip that other programs can open, holding well-formed XML
const dir = mkdtempSync(join(tmpdir(), "xlsx-"));
try {
  const file = join(dir, "t.xlsx");
  writeFileSync(file, toXlsx(sheets));
  assert.match(execFileSync("unzip", ["-t", file]).toString(), /No errors detected/);
  const read = (name: string) => execFileSync("unzip", ["-p", file, name.replace(/[[\]]/g, "\\$&")]).toString();
  for (const name of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml",
    "xl/sharedStrings.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml"]) {
    execFileSync("xmllint", ["--noout", "-"], { input: read(name) });
  }
  const strings = read("xl/sharedStrings.xml");
  assert.ok(strings.includes("Tom &amp; &quot;Jerry&quot; &lt;1&gt;") && strings.includes("blue 牛奶  packet"));
  assert.ok(!read("xl/worksheets/sheet3.xml").includes("<f>")); // never a formula
} finally {
  rmSync(dir, { recursive: true });
}
console.log("xlsx tests passed");
