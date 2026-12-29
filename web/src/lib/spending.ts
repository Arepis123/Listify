// Spending overview: confirmed receipts grouped by month, category and store.
// The printed receipt total is what was paid, so it's the source of truth; whatever the item
// lines don't explain (discounts, rounding, lines left out at review) is shown as one row.

import { itemKey } from "./item-names";

export interface SpendLine {
  item_name: string | null;
  raw_name: string;
  line_total: number;
  is_discount: boolean;
  excluded: boolean;
  list_items: { category_id: string | null } | null;
}

export interface SpendReceipt {
  id: string;
  list_id: string | null;
  total: number | null;
  store_name: string | null;
  purchased_at: string | null; // yyyy-mm-dd
  confirmed_at: string | null;
  lists: { title: string; store_name: string | null } | null;
  receipt_lines: SpendLine[];
  /** typed in without a receipt (see fromExpense) */
  manual?: true;
}

/** Spending typed in without a receipt */
export interface Expense {
  id: string;
  amount: number;
  /** where, or what for */
  place: string;
  spent_on: string; // yyyy-mm-dd
  category_id: string | null;
}

/** As a one-line receipt, so it counts everywhere a receipt does. */
export function fromExpense(e: Expense): SpendReceipt {
  return {
    id: e.id, list_id: null, total: Number(e.amount), store_name: e.place, purchased_at: e.spent_on, confirmed_at: null,
    lists: null, manual: true,
    receipt_lines: [{
      item_name: e.place, raw_name: e.place, line_total: Number(e.amount), is_discount: false, excluded: false,
      list_items: { category_id: e.category_id },
    }],
  };
}

export const ADJUSTMENT = "adjust";
export const UNKNOWN_STORE = "Unknown store";

export interface Group {
  key: string;
  name: string;
  amount: number;
  items: { name: string; amount: number; count: number }[];
}

export interface MonthSummary {
  month: string; // yyyy-mm
  total: number;
  receipts: (SpendReceipt & { amount: number; date: string; store: string })[];
  categories: Group[]; // largest first; the adjustment row (if any) last
  stores: Group[];
}

type MonthReceipt = MonthSummary["receipts"][number];

/** One row per trip to the store: receipts of the same trip, store and day are shown together. */
export function receiptRows(receipts: MonthReceipt[]): (MonthReceipt & { count: number })[] {
  const rows = new Map<string, MonthReceipt & { count: number }>();
  for (const r of receipts) {
    const key = r.list_id && !r.manual ? `${r.list_id} ${r.date} ${r.store}` : r.id;
    const row = rows.get(key);
    if (row) { row.amount = round(row.amount + r.amount); row.count++; }
    else rows.set(key, { ...r, count: 1 });
  }
  return [...rows.values()];
}

/**
 * Where most of the month went, or null when that can't be said: the biggest part has no category,
 * or there's only one.
 */
export function biggestCategory(m: MonthSummary): { name: string; amount: number } | null {
  const groups = m.categories.filter((g) => g.key !== ADJUSTMENT);
  return groups.length > 1 && groups[0].key ? { name: groups[0].name, amount: groups[0].amount } : null;
}

const TZ = "Asia/Kuala_Lumpur";
const round = (n: number) => Math.round(n * 100) / 100;

/** yyyy-mm-dd in Malaysian time */
export function localDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(iso));
}

export function receiptDate(r: Pick<SpendReceipt, "purchased_at" | "confirmed_at">): string | null {
  return r.purchased_at ?? (r.confirmed_at ? localDate(r.confirmed_at) : null);
}

/** "2026-12" -> "2026-11" (delta months) */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function isMonth(s: string | undefined): s is string {
  return !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

/** long: "December 2026" · full: "December" · short: "Dec" */
export function monthLabel(month: string, style: "long" | "full" | "short" = "long"): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-MY", {
    month: style === "short" ? "short" : "long", ...(style === "long" ? { year: "numeric" } : {}), timeZone: "UTC",
  });
}

/** What a receipt cost: the printed total, or the lines' sum when OCR didn't find a total. */
export function receiptAmount(r: SpendReceipt): number {
  if (r.total !== null && r.total !== undefined) return Number(r.total);
  return round(r.receipt_lines.filter((l) => !l.excluded).reduce((s, l) => s + Number(l.line_total), 0));
}

/** Total spent per month, for every month that has receipts. */
export function monthlyTotals(receipts: SpendReceipt[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of receipts) {
    const d = receiptDate(r);
    if (!d) continue;
    const m = d.slice(0, 7);
    out.set(m, round((out.get(m) ?? 0) + receiptAmount(r)));
  }
  return out;
}

function addTo(groups: Map<string, Group>, key: string, name: string, amount: number, item?: string) {
  const g = groups.get(key) ?? { key, name, amount: 0, items: [] };
  if (g.name === g.name.toLowerCase() && name !== name.toLowerCase()) g.name = name; // prefer "Lotus's" over "lotus's"
  g.amount += amount;
  if (item) {
    const it = g.items.find((i) => itemKey(i.name) === itemKey(item));
    if (it) { it.amount += amount; it.count++; } else g.items.push({ name: item, amount, count: 1 });
  }
  groups.set(key, g);
}

function finish(groups: Map<string, Group>): Group[] {
  return [...groups.values()]
    .map((g) => ({
      ...g,
      amount: round(g.amount),
      items: g.items.map((i) => ({ ...i, amount: round(i.amount) })).sort((a, b) => b.amount - a.amount),
    }))
    .filter((g) => Math.abs(g.amount) >= 0.01)
    .sort((a, b) => (a.key === ADJUSTMENT ? 1 : b.key === ADJUSTMENT ? -1 : b.amount - a.amount));
}

/**
 * @param categoryNames category id -> name (household categories)
 * @param uncategorised name for items without a category
 */
export function summariseMonth(
  receipts: SpendReceipt[], month: string, categoryNames: Map<string, string>, uncategorised: string,
): MonthSummary {
  const inMonth = receipts
    .map((r) => {
      const date = receiptDate(r) ?? "";
      const store = (r.store_name || r.lists?.store_name || "").trim() || UNKNOWN_STORE;
      return { ...r, amount: receiptAmount(r), date, store };
    })
    .filter((r) => r.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date));

  const categories = new Map<string, Group>();
  const stores = new Map<string, Group>();
  for (const r of inMonth) {
    let explained = 0;
    for (const l of r.receipt_lines) {
      if (l.excluded || l.is_discount) continue;
      const amount = Number(l.line_total);
      const catId = l.list_items?.category_id ?? "";
      const name = catId && categoryNames.has(catId) ? categoryNames.get(catId)! : uncategorised;
      addTo(categories, catId && categoryNames.has(catId) ? catId : "", name, amount,
        (l.item_name || l.raw_name).trim());
      explained += amount;
    }
    // discounts, rounding and anything left out at review, so categories add up to what was paid
    addTo(categories, ADJUSTMENT, "Discounts & adjustments", r.amount - explained);
    addTo(stores, r.store.toLowerCase(), r.store, r.amount);
  }

  return {
    month,
    total: round(inMonth.reduce((s, r) => s + r.amount, 0)),
    receipts: inMonth,
    categories: finish(categories),
    stores: finish(stores),
  };
}
