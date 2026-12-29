// What a list will roughly cost, from what the household paid last time. Every confirmed receipt
// leaves its prices on the list items it was matched to, so past items say both how something was
// written on a list ("2 milk", "0.5 kg bawang merah") and what that cost.

import { itemKey } from "./item-names";
import { storeKey } from "./store-names";

/** An item from a past trip that has a price */
export interface PastItem {
  name: string;
  quantity: number | string;
  unit: string | null;
  line_total: number | string;
  store: string | null;
}

/** Item key -> what it cost last: per unit it was listed in, and in total whatever the amount */
export type PriceBook = Record<string, { per: Record<string, number>; last: number }>;

/** Units that measure the same thing, so 500 g is priced from kg and 2 pkt from pack. */
const UNITS: Record<string, [string, number]> = {
  "": ["", 1], pcs: ["", 1], kg: ["kg", 1], g: ["kg", 0.001], l: ["l", 1], ml: ["l", 0.001], pack: ["pack", 1], pkt: ["pack", 1],
};

/** An amount in the unit it's compared in: 500 g is 0.5 kg. */
export function amountIn(quantity: number | string, unit: string | null): { unit: string; amount: number } {
  const u = (unit ?? "").trim().toLowerCase();
  const [base, factor] = UNITS[u] ?? [u, 1];
  return { unit: base, amount: Number(quantity) * factor };
}

/**
 * @param past newest first
 * @param store the store the list is for: its own last price wins over a newer one elsewhere
 */
export function priceBook(past: PastItem[], store: string | null): PriceBook {
  const book: PriceBook = {};
  const wanted = store ? storeKey(store) : null;
  const here = (p: PastItem) => !!wanted && !!p.store && storeKey(p.store) === wanted;
  for (const p of [...past.filter(here), ...past.filter((p) => !here(p))]) {
    const cost = Number(p.line_total);
    const key = itemKey(p.name);
    const { unit, amount } = amountIn(p.quantity, p.unit);
    if (!key || !(cost > 0) || !(amount > 0)) continue;
    const entry = (book[key] ??= { per: {}, last: cost });
    entry.per[unit] ??= cost / amount;
  }
  return book;
}

export interface Estimate {
  total: number;
  /** items that have a price */
  priced: number;
  /** names of items never bought before (or never with a price) */
  unpriced: string[];
}

/**
 * The amount on the list times the last price per that unit. Bought before but listed in another
 * unit ("1 kg chicken", then "2 chicken"): the two can't be converted, so what it cost last time.
 */
export function estimateList(items: { name: string; quantity: number | string; unit: string | null }[], book: PriceBook): Estimate {
  const out: Estimate = { total: 0, priced: 0, unpriced: [] };
  for (const i of items) {
    const known = Object.hasOwn(book, itemKey(i.name)) ? book[itemKey(i.name)] : undefined;
    if (!known) { out.unpriced.push(i.name); continue; }
    const { unit, amount } = amountIn(i.quantity, i.unit);
    const per = known.per[unit];
    out.total += per !== undefined ? per * amount : known.last;
    out.priced++;
  }
  out.total = Math.round(out.total * 100) / 100;
  return out;
}
