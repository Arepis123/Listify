// Which months an export covers: everything ("all"), a year ("2026") or a month ("2026-12").
// Used on the page and on the server, so it has no other imports than month names.
import { addMonths, monthLabel } from "./spending";

export type Period = string;

export function isPeriod(p: unknown): p is Period {
  return typeof p === "string" && /^(all|\d{4}(-(0[1-9]|1[0-2]))?)$/.test(p);
}

/** First day, and the first day after it (yyyy-mm-dd); null for everything. */
export function periodRange(p: Period): { from: string; to: string } | null {
  if (p === "all") return null;
  if (p.length === 4) return { from: `${p}-01-01`, to: `${Number(p) + 1}-01-01` };
  return { from: `${p}-01`, to: `${addMonths(p, 1)}-01` };
}

export function periodLabel(p: Period): string {
  return p === "all" ? "Everything" : p.length === 4 ? p : monthLabel(p);
}

/** Years to choose from, newest first. Months are yyyy-mm. */
export function yearsBetween(first: string, last: string): string[] {
  const [a, b] = [Number(first.slice(0, 4)), Number(last.slice(0, 4))];
  return Array.from({ length: Math.max(1, b - a + 1) }, (_, i) => String(b - i));
}

/** Months of a year to choose from (yyyy-mm): none before the first or after the last one. */
export function monthsOf(year: string, first: string, last: string): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).filter((m) => m >= first && m <= last);
}

/** PostgREST filter: `date` in the range or, where it's empty, the time `fallback` (Malaysian days). */
export function rangeFilter({ from, to }: { from: string; to: string }, date: string, fallback: string, dateIsTime = false): string {
  const at = (d: string) => `${d}T00:00:00+08:00`;
  const [f, t] = dateIsTime ? [at(from), at(to)] : [from, to];
  return `and(${date}.gte.${f},${date}.lt.${t}),and(${date}.is.null,${fallback}.gte.${at(from)},${fallback}.lt.${at(to)})`;
}

export type ExportStatus = "waiting" | "working" | "ready" | "failed";

/** A row of the exports table, as shown on the page */
export interface ExportJob {
  id: string;
  household_id: string;
  period: Period;
  status: ExportStatus;
  bytes: number | null;
  created_at: string;
}
export const EXPORT_COLUMNS = "id, household_id, period, status, bytes, created_at";

/**
 * What to list: only the newest file per household and period (an older one is just out of date).
 * A failed try is shown while it's the latest, next to the last file that did work.
 * @param jobs newest first
 */
export function newestExports(jobs: ExportJob[]): ExportJob[] {
  const made = new Set<string>();
  const seen = new Set<string>();
  return jobs.filter((j) => {
    const key = `${j.household_id} ${j.period}`;
    const show = j.status === "failed" ? !seen.has(key) : !made.has(key);
    seen.add(key);
    if (j.status !== "failed") made.add(key);
    return show;
  });
}

/** Files are deleted after this */
export const KEEP_DAYS = 7;
