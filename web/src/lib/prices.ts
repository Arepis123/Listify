// Price history grouped per item. Items sold by weight are compared per kg; a purchase of such an
// item without a recorded weight (a pre-packed bag, or the weight wasn't entered) still counts as
// a purchase but is left out of the per-kg price range, since per-item and per-kg prices can't be
// compared.

import { itemKey } from "./item-names";

export interface PriceRow {
  id: string;
  item_name: string;
  raw_name: string;
  quantity: number;
  unit_price: number | null;
  line_total: number;
  store_name: string | null;
  purchased_at: string | null;
  unit: "kg" | null;
}

export interface PriceSummary {
  name: string;
  /** true when any purchase recorded a weight: prices are shown per kg */
  weighed: boolean;
  /** latest comparable purchase (the latest weighed one for weighed items) */
  last: PriceRow;
  /** price of `last`: per kg when weighed, per item otherwise */
  lastPrice: number;
  min: number;
  max: number;
  count: number;
  history: PriceRow[];
}

const HISTORY = 6;

/** What one unit cost: per kg for weighed purchases, per item otherwise. */
export function rowPrice(r: PriceRow): number {
  return Number(r.unit_price ?? r.line_total);
}

/** @param rows newest first */
export function summarisePrices(rows: PriceRow[]): PriceSummary[] {
  const groups = new Map<string, PriceRow[]>();
  for (const r of rows) {
    const key = itemKey(r.item_name) || r.item_name.trim().toLowerCase(); // "Apple" and "Apples" together
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const out: PriceSummary[] = [];
  for (const all of groups.values()) {
    const kg = all.filter((r) => r.unit === "kg");
    const weighed = kg.length > 0;
    const comparable = weighed ? kg : all;
    const prices = comparable.map(rowPrice);
    out.push({
      name: all[0].item_name, // as last bought
      weighed,
      last: comparable[0],
      lastPrice: prices[0],
      min: Math.min(...prices),
      max: Math.max(...prices),
      count: all.length,
      history: all.slice(0, HISTORY),
    });
  }
  return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
