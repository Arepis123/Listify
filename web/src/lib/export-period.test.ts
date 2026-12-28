// Run: npx tsx src/lib/export-period.test.ts
import assert from "node:assert/strict";
import { type ExportJob, isPeriod, monthsOf, newestExports, periodLabel, periodRange, rangeFilter, yearsBetween } from "./export-period";

for (const p of ["all", "2026", "2026-01", "2026-12"]) assert.ok(isPeriod(p), p);
for (const p of ["", "2026-13", "2026-00", "2026-1", "26", "all ", null, 2026, "2026-12),id.gt.0"]) assert.ok(!isPeriod(p), String(p));

assert.equal(periodRange("all"), null);
assert.deepEqual(periodRange("2026"), { from: "2026-01-01", to: "2027-01-01" });
assert.deepEqual(periodRange("2026-12"), { from: "2026-12-01", to: "2027-01-01" }); // over the new year
assert.deepEqual(periodRange("2028-02"), { from: "2028-02-01", to: "2028-03-01" });
assert.deepEqual(["all", "2026", "2026-12"].map(periodLabel), ["Everything", "2026", "December 2026"]);

assert.deepEqual(yearsBetween("2024-11", "2026-02"), ["2026", "2025", "2024"]);
assert.deepEqual(yearsBetween("2026-02", "2026-02"), ["2026"]);
assert.deepEqual(monthsOf("2024", "2024-11", "2026-02"), ["2024-11", "2024-12"]);
assert.deepEqual(monthsOf("2026", "2024-11", "2026-02"), ["2026-01", "2026-02"]);
assert.equal(monthsOf("2025", "2024-11", "2026-02").length, 12);

assert.equal(rangeFilter({ from: "2026-12-01", to: "2027-01-01" }, "purchased_at", "confirmed_at"),
  "and(purchased_at.gte.2026-12-01,purchased_at.lt.2027-01-01),"
  + "and(purchased_at.is.null,confirmed_at.gte.2026-12-01T00:00:00+08:00,confirmed_at.lt.2027-01-01T00:00:00+08:00)");

const job = (id: string, period: string, status: string, household_id = "h") => ({ id, period, status, household_id }) as ExportJob;
const shown = (...jobs: ExportJob[]) => newestExports(jobs).map((j) => j.id);
assert.deepEqual(shown(job("3", "2026", "ready"), job("2", "2026-12", "ready"), job("1", "2026", "ready")), ["3", "2"]);
assert.deepEqual(shown(job("2", "2026", "ready", "other"), job("1", "2026", "ready")), ["2", "1"]);
assert.deepEqual(shown(job("3", "2026", "failed"), job("2", "2026", "failed"), job("1", "2026", "ready")), ["3", "1"]);
assert.deepEqual(shown(job("2", "2026", "ready"), job("1", "2026", "failed")), ["2"]);
console.log("export-period tests passed");
