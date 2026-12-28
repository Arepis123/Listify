// Run: npx tsx src/lib/budget.test.ts
import assert from "node:assert/strict";
import {
  alertLevel, budgetFor, budgetLeft, budgetState, daysLeft, daysLeftText, parseAmount, usualSpend,
} from "./budget";

// a budget repeats until changed; earlier months keep the one they had
const rows = [
  { month: "2026-12-01", amount: "900.00" }, // numeric columns arrive as numbers or strings
  { month: "2026-10-01", amount: 800 },
];
assert.equal(budgetFor(rows, "2026-09"), null);
assert.equal(budgetFor(rows, "2026-10"), 800);
assert.equal(budgetFor(rows, "2026-11"), 800);
assert.equal(budgetFor(rows, "2026-12"), 900);
assert.equal(budgetFor(rows, "2027-03"), 900);
assert.equal(budgetFor([], "2026-12"), null);
// removed from January on
assert.equal(budgetFor([...rows, { month: "2027-01-01", amount: null }], "2027-02"), null);
assert.equal(budgetFor([...rows, { month: "2027-01-01", amount: null }], "2026-12"), 900);

// states at the edges
assert.equal(budgetState(639.99, 800), "ok");
assert.equal(budgetState(640, 800), "near");
assert.equal(budgetState(800, 800), "near"); // all used, not over
assert.equal(budgetState(800.01, 800), "over");
assert.equal(budgetLeft(845, 800), -45);
assert.equal(budgetLeft(0.1 + 0.2, 1), 0.7);

assert.equal(alertLevel(639.99, 800), null);
assert.equal(alertLevel(640, 800), 80);
assert.equal(alertLevel(799.99, 800), 80);
assert.equal(alertLevel(800, 800), 100);
assert.equal(alertLevel(1200, 800), 100);

assert.equal(daysLeft("2026-12-28"), 3);
assert.equal(daysLeft("2028-02-01"), 28); // leap year
assert.equal(daysLeftText("2026-12-30"), "1 day to go");
assert.equal(daysLeftText("2026-12-31"), "last day of the month");

// usual spend: finished months only, rounded up to RM 10
const totals = new Map([["2026-10", 700], ["2026-11", 766.8], ["2026-12", 90]]);
assert.equal(usualSpend(totals, "2026-12"), 740);
assert.equal(usualSpend(new Map([["2026-12", 90]]), "2026-12"), null);

assert.equal(parseAmount("800"), 800);
assert.equal(parseAmount("RM 1,200.50"), 1200.5);
assert.equal(parseAmount("35,50"), 35.5);
assert.equal(parseAmount("1,200"), 1200);
for (const bad of ["", "abc", "0", "-5", "1.2.3", "99999999"]) assert.equal(parseAmount(bad), null, bad);

console.log("budget: ok");
