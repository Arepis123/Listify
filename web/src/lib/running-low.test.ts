// Run: npx tsx src/lib/running-low.test.ts
import assert from "node:assert/strict";
import { type Purchase, runningLow, runsOut, shoppedOn, usuals } from "./running-low";

const buy = (name: string, day: string, quantity: number | string = 1, unit: string | null = null): Purchase => ({ name, day, quantity, unit });
const one = (...p: Purchase[]) => usuals(p)[0];

// bought once says nothing; twice does. Order doesn't matter, and names are matched like everywhere
assert.deepEqual(usuals([buy("Ghee", "2026-12-04")]), []);
assert.deepEqual(one(buy("Tomatoes", "2026-12-19"), buy("tomato", "2026-12-04")),
  { key: one(buy("tomato", "2026-12-04"), buy("tomato", "2026-12-19")).key, name: "Tomatoes", quantity: 1, unit: null, last: "2026-12-19", lasts: 15 });
assert.equal(one(buy("Susu", "2026-12-04"), buy("Susu", "2026-12-19"), buy("Susu", "2026-12-29")).lasts, 13); // 15 and 10 days

// the amount counts
assert.equal(one(buy("Ayam", "2026-12-19", 2), buy("Ayam", "2026-12-29", 1)).lasts, 5);
assert.equal(one(buy("Susu", "2026-12-01", 1), buy("Susu", "2026-12-11", "2")).lasts, 20);
assert.equal(one(buy("Ikan", "2026-12-01", 500, "g"), buy("Ikan", "2026-12-08", 1, "kg")).lasts, 14);
assert.equal(one(buy("Ikan", "2026-12-01", 1, "kg"), buy("Ikan", "2026-12-08", 3)).lasts, 7); // kg and pieces: how often
const prawns = one(buy("Udang", "2026-12-01", 0.45, "kg"), buy("Udang", "2026-12-11", 0.528, "kg"));
assert.deepEqual([prawns.quantity, prawns.unit], [0.5, "kg"]); // nobody plans 0.528 kg

// back the next day for more is the same purchase
assert.deepEqual(usuals([buy("Roti", "2026-12-18"), buy("Roti", "2026-12-19")]), []);
assert.equal(one(buy("Roti", "2026-12-01"), buy("Roti", "2026-12-02"), buy("Roti", "2026-12-11")).lasts, 5); // 2 in 10 days

// suggested when it runs out by the shopping day (or within two days after), soonest first
const all = usuals([buy("Tempe", "2026-12-04"), buy("Tempe", "2026-12-19"), buy("Susu", "2026-12-09"), buy("Susu", "2026-12-19"), buy("Beras", "2026-10-19"), buy("Beras", "2026-12-19")]);
const names = (day: string, skip?: Parameters<typeof runningLow>[2]) => runningLow(all, day, skip).map((u) => u.name);
assert.equal(runsOut(all.find((u) => u.name === "Tempe")!), "2027-01-03");
assert.deepEqual(names("2026-12-26"), []);
assert.deepEqual(names("2026-12-27"), ["Susu"]);
assert.deepEqual(names("2027-01-01"), ["Susu", "Tempe"]); // a list planned for later looks ahead
assert.deepEqual(names("2027-01-01", (u) => u.name === "Susu"), ["Tempe"]); // on the list already, or not needed
// not bought for ages: they stopped buying it. Rice, every two months, isn't given up as quickly
assert.deepEqual(names("2027-03-01"), ["Beras"]);
assert.deepEqual(names("2027-07-01"), []);

// the day of a trip
const trip = { receiptDays: [null], ticked: ["2026-12-19T03:00:00Z", "2026-12-19T04:00:00Z", "2026-12-28T04:00:00Z", null], completed_at: "2026-12-28T04:00:00Z" };
assert.equal(shoppedOn(trip), "2026-12-19"); // receipt without a date, confirmed nine days late
assert.equal(shoppedOn({ ...trip, receiptDays: ["2026-12-18", "2026-12-19"] }), "2026-12-18"); // two receipts
assert.equal(shoppedOn({ ...trip, receiptDays: ["2026-10-02"] }), "2026-10-02"); // an old receipt scanned today
assert.equal(shoppedOn({ ...trip, receiptDays: ["2062-12-19"] }), "2026-12-19"); // misread years
assert.equal(shoppedOn({ ...trip, receiptDays: ["2016-12-19"] }), "2026-12-19");
assert.equal(shoppedOn({ receiptDays: [], ticked: [], completed_at: "2026-12-27T17:00:00Z" }), "2026-12-28"); // Malaysian time

console.log("running low tests passed");
