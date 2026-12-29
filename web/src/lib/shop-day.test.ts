// Run: npx tsx src/lib/shop-day.test.ts
import assert from "node:assert/strict";
import { addDays, bySoonest, dayChoices, isDay, plannedFor, shopDayLabel, willRemind } from "./shop-day";

const today = "2026-12-29"; // a Tuesday

assert.equal(shopDayLabel(today, today), "Today");
assert.equal(shopDayLabel("2026-12-30", today), "Tomorrow");
assert.equal(shopDayLabel("2027-01-02", today), "Sat 2 Jan");
assert.equal(shopDayLabel("2026-12-26", today), "Sat 26 Dec"); // the day has passed
assert.equal(shopDayLabel("2027-01-01", "2026-12-31"), "Tomorrow"); // over New Year
assert.equal(plannedFor("2026-12-30", today), "Planned for tomorrow");
assert.equal(plannedFor("2027-01-02", today), "Planned for Sat 2 Jan");
assert.equal(addDays("2028-02-28", 1), "2028-02-29");

// a week to tap, plus the chosen day when it's another one
assert.deepEqual(dayChoices("", today), ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"]);
assert.equal(dayChoices("2027-01-02", today).length, 7);
assert.equal(dayChoices("2027-01-09", today).at(-1), "2027-01-09");
assert.equal(dayChoices("2026-12-26", today)[0], "2026-12-26");

// only real days
for (const ok of [today, "2028-02-29"]) assert.ok(isDay(ok), ok);
for (const bad of ["", "2026-02-30", "2026-13-01", "29/12/2026", "2026-12-29T00:00", "tomorrow"]) assert.ok(!isDay(bad), bad);

// reminders go out at 8 am in Malaysia (00:00 UTC)
assert.ok(willRemind("2026-12-30", new Date("2026-12-29T15:59:00Z"))); // 11:59 pm the day before
assert.ok(willRemind("2026-12-30", new Date("2026-12-29T23:59:00Z"))); // 7:59 am the same day
assert.ok(!willRemind("2026-12-30", new Date("2026-12-30T00:00:00Z"))); // 8:00 am
assert.ok(!willRemind("2026-12-29", new Date("2026-12-30T00:00:00Z")));

// soonest first, lists without a day after them in the order they were in
const lists = [{ id: "new", shop_on: null }, { id: "sat", shop_on: "2027-01-02" }, { id: "old", shop_on: null }, { id: "today", shop_on: today }];
assert.deepEqual(lists.sort(bySoonest).map((l) => l.id), ["today", "sat", "new", "old"]);

console.log("shop day tests passed");
