// Run: npx tsx src/lib/list-name.test.ts
import assert from "node:assert/strict";
import { defaultListBase, uniqueListName } from "./list-name";

// Malaysian date, not UTC: 2 Dec 17:30 UTC is already 3 Dec in Kuala Lumpur
assert.equal(defaultListBase(new Date("2026-12-02T17:30:00Z")), "Groceries 3 Dec 26");
assert.equal(defaultListBase(new Date("2026-12-02T15:59:00Z")), "Groceries 2 Dec 26");
// three-letter months (not "Sept"), two-digit year
assert.equal(defaultListBase(new Date("2026-09-14T04:00:00Z")), "Groceries 14 Sep 26");
assert.equal(defaultListBase(new Date("2031-01-05T04:00:00Z")), "Groceries 5 Jan 31");

const base = "Groceries 3 Dec 26";
assert.equal(uniqueListName(base, []), base);
assert.equal(uniqueListName(base, ["Weekly groceries"]), base);
assert.equal(uniqueListName(base, [base]), `${base} - 2`);
assert.equal(uniqueListName(base, [base, `${base} - 2`]), `${base} - 3`);
// a gap is reused (the "- 2" list was renamed or deleted)
assert.equal(uniqueListName(base, [base, `${base} - 3`]), `${base} - 2`);
// the base was renamed but "- 2" still exists: the plain name is free again
assert.equal(uniqueListName(base, [`${base} - 2`]), base);
// case-insensitive
assert.equal(uniqueListName(base, ["groceries 3 dec 26"]), `${base} - 2`);

console.log("list-name tests passed");
