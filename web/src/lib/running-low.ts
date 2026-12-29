// "Running low?" on a list being planned: things the household buys again and again that will have
// run out by the shopping day. Worked out from past trips, so nobody has to keep track of anything.
//
// Rules, tried on a real household's trips: something bought only once says nothing about when
// it's needed again (24 of those would have been suggested before one trip; 1 was bought), so it
// takes two purchases. How much was bought counts: if 2 packs lasted 10 days, 1 lasts about 5.
import { amountIn } from "./estimate";
import { itemKey } from "./item-names";
import { addDays } from "./shop-day";
import { localDate } from "./spending";

export interface Purchase { name: string; quantity: number | string; unit: string | null; day: string }

/** Something bought at least twice */
export interface Usual {
  key: string;
  /** name, amount and day it was last bought with */
  name: string;
  quantity: number;
  unit: string | null;
  last: string;
  /** about how many days that amount lasts */
  lasts: number;
}

/** Suggested when it runs out by the shopping day, or this many days after */
const AHEAD = 2;
/** Trips this close together (forgot something) count as one purchase */
const SAME_TRIP = 2;

const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * The day a finished trip's shopping was done: the date on its receipt or, without a believable
 * one, the day most items were ticked. Not the day it was finished: a receipt confirmed a week
 * late would make everything look a week fresher.
 */
export function shoppedOn(trip: { receiptDays: (string | null)[]; ticked: (string | null)[]; completed_at: string }): string {
  const count = new Map<string, number>();
  for (const t of trip.ticked) if (t) count.set(localDate(t), (count.get(localDate(t)) ?? 0) + 1);
  const [ticked] = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? [localDate(trip.completed_at)];
  // the reader can get a year wrong: not from the future, or more than a year before
  const printed = trip.receiptDays.filter((d): d is string => !!d && d <= addDays(ticked, 1) && between(d, ticked) <= 365).sort()[0];
  return printed ?? ticked;
}

export function usuals(bought: Purchase[]): Usual[] {
  const items = new Map<string, Purchase[]>();
  for (const p of [...bought].sort((a, b) => a.day.localeCompare(b.day))) {
    const key = itemKey(p.name);
    if (key && Number(p.quantity) > 0) items.set(key, [...(items.get(key) ?? []), p]);
  }
  const out: Usual[] = [];
  for (const [key, all] of items) {
    const buys: { day: string; unit: string; amount: number }[] = [];
    for (const p of all) {
      const { unit, amount } = amountIn(p.quantity, p.unit);
      const prev = buys.at(-1);
      if (prev && between(prev.day, p.day) <= SAME_TRIP) {
        if (prev.unit === unit) prev.amount += amount;
      } else buys.push({ day: p.day, unit, amount });
    }
    if (buys.length < 2) continue;
    const newest = all.at(-1)!, last = buys.at(-1)!;
    const days = between(buys[0].day, last.day);
    // what was bought before the last time is what those days were lived on. "1 kg" and "2" can't
    // be compared, so then it's just how often it's bought
    const same = buys.every((b) => b.unit === last.unit);
    const used = buys.slice(0, -1).reduce((s, b) => s + b.amount, 0);
    const lasts = Math.max(1, Math.round(same ? (days / used) * last.amount : days / (buys.length - 1)));
    const q = Number(newest.quantity);
    out.push({
      key, name: newest.name, unit: newest.unit, last: last.day, lasts,
      quantity: Number.isInteger(q) ? q : Math.max(0.1, Math.round(q * 10) / 10), // 0.528 kg: about half a kilo
    });
  }
  return out;
}

export const runsOut = (u: Usual) => addDays(u.last, u.lasts);

/**
 * What to suggest for a trip on `day`, first to run out on top. Something not bought for three
 * times as long as it lasts (and at least a month) isn't bought any more.
 */
export function runningLow(all: Usual[], day: string, skip: (u: Usual) => boolean = () => false): Usual[] {
  return all.filter((u) => runsOut(u) <= addDays(day, AHEAD) && between(u.last, day) <= Math.max(30, 3 * u.lasts) && !skip(u))
    .sort((a, b) => runsOut(a).localeCompare(runsOut(b)) || a.name.localeCompare(b.name));
}

// ---- "Not needed": kept on this phone, until the item is bought again ----

/** item key -> when it was last bought at the time */
export type NotNeeded = Record<string, string>;
const STORE = "listify:not-needed";

export function loadNotNeeded(): NotNeeded {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? "{}");
    return saved && typeof saved === "object" ? (saved as NotNeeded) : {};
  } catch {
    return {};
  }
}

export function saveNotNeeded(items: NotNeeded): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(items));
  } catch {
    // private mode / storage full: it's gone while the page stays open
  }
}
