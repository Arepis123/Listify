// Run: npx tsx src/lib/whats-new.test.ts
import assert from "node:assert/strict";
import { howToLink } from "./guide";
import { UPDATES, type Update, hasSeen, isDaytime } from "./whats-new";

// newest first, one per day, and every item opens a how-to that exists
UPDATES.forEach((u, i) => {
  assert.match(u.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(u.date).toISOString().slice(0, 10), u.date, `${u.date} isn't a day`);
  if (i) assert.ok(u.date < UPDATES[i - 1].date, `${UPDATES[i - 1].date} has to be later than ${u.date}`);
  assert.ok(u.summary.length > 0 && u.summary.length <= 38, `${u.date}: the summary has to fit on one line of the note`);
  assert.ok(u.items.length > 0, u.date);
  for (const item of u.items) {
    assert.ok(howToLink(item.howTo), `${u.date}: no how-to "${item.howTo}"`);
    assert.doesNotMatch(item.title + item.text + u.summary, /\p{Extended_Pictographic}/u);
  }
});

// shown once per update: seen now, and back when a later one is added
const update = (date: string): Update => ({ date, summary: "", items: [] });
const now = [update("2026-12-29")];
const later = [update("2027-02-01"), ...now];
assert.equal(hasSeen(undefined, now), false);
assert.equal(hasSeen({ tour_seen: true }, now), false);
assert.equal(hasSeen({ news_seen: "2026-12-29" }, now), true);
assert.equal(hasSeen({ news_seen: "2026-12-29" }, later), false);
assert.equal(hasSeen({ news_seen: "2027-02-01" }, later), true);
assert.equal(hasSeen({ news_seen: 5 }, now), false);
assert.equal(hasSeen(undefined, []), true); // nothing to announce

// phones are told by day, Malaysian time (8 hours ahead of UTC)
const at = (utc: string) => isDaytime(new Date(`2026-12-29T${utc}:00Z`));
assert.deepEqual(["00:00", "08:00", "12:59"].map(at), [true, true, true]); // 8 am, 4 pm, 8:59 pm
assert.deepEqual(["13:00", "16:00", "23:59"].map(at), [false, false, false]); // 9 pm, midnight, 7:59 am

console.log(`what's new: ${UPDATES.length} update(s), newest ${UPDATES[0].date}`);
