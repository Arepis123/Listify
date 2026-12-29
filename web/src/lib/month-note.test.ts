// Run: npx tsx src/lib/month-note.test.ts
import assert from "node:assert/strict";
import { hasSeenMonth, monthSeen, monthText, noteMonth } from "./month-note";

// the first week of a month, about the month before
assert.equal(noteMonth("2027-01-01"), "2026-12");
assert.equal(noteMonth("2027-01-07"), "2026-12");
assert.equal(noteMonth("2027-01-08"), null);
assert.equal(noteMonth("2026-12-31"), null);

const plain = (t: string | null) => t?.replace(/\u00a0/g, " ");
const m = { month: "2026-12", spent: 820, budget: 900, before: 700 };
assert.equal(plain(monthText(m).title), "RM 820.00 spent in December");
assert.equal(plain(monthText(m).compared), "RM 80.00 under the budget of RM 900.");
assert.equal(plain(monthText({ ...m, budget: null }).compared), "RM 120.00 more than November.");
assert.equal(monthText({ ...m, budget: null, before: 0 }).compared, null);

// seen: per household and per month, and the account keeps one month only
const once = monthSeen({ news_seen: "2026-12-31" }, "2026-12", "home");
assert.deepEqual(once, { month_seen: { month: "2026-12", households: ["home"] } });
assert.ok(hasSeenMonth(once, "2026-12", "home"));
assert.ok(!hasSeenMonth(once, "2026-12", "mine"));
assert.ok(!hasSeenMonth(once, "2027-01", "home"));
assert.deepEqual(monthSeen(once, "2026-12", "mine").month_seen.households, ["home", "mine"]);
assert.deepEqual(monthSeen(once, "2026-12", "home"), once);
assert.deepEqual(monthSeen(once, "2027-01", "mine").month_seen, { month: "2027-01", households: ["mine"] });
for (const odd of [undefined, {}, { month_seen: null }, { month_seen: "x" }, { month_seen: { month: "2026-12", households: "home" } }]) {
  assert.ok(!hasSeenMonth(odd, "2026-12", "home"));
}

console.log("month note tests passed");
