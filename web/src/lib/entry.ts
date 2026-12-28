// Reading what people type or paste as list items: "2 milk", "ayam 1kg", or a whole WhatsApp
// message. Also what happens when an item turns out to be on the list already.
import { type Known, UNIT, itemKey, unitOf } from "./item-names";
import type { ListItem } from "./types";

export interface Entry {
  name: string;
  quantity: number;
  unit: string | null;
  /** an amount was written ("2 milk"), not just the name */
  amount: boolean;
}

/** Products whose name starts with a number: "100 Plus" isn't a hundred of something. */
const NUMBER_NAMES = /^(100\s*plus|7\s*up|\d\s*in\s*1)\b/i;
const LEADING = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(?:[x×](?=\\s)|(${UNIT}))?\\s+(?:of\\s+)?(.+)$`, "i");
/** "milk x2", "milk × 2 pkt". The space matters: "Kotex 2" isn't two of "Kote". */
const TIMES = new RegExp(`^(.+?)(?:\\s+x|\\s*×)\\s*(\\d+(?:[.,]\\d+)?)\\s*(${UNIT})?$`, "i");

const number = (s: string) => Number(s.replace(",", "."));
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "2 milk", "milk x2", "1.5 kg chicken" -> name, quantity and unit */
export function parseEntry(raw: string): Entry {
  const s = raw.trim();
  const lead = NUMBER_NAMES.test(s) ? null : s.match(LEADING);
  const times = lead ? null : s.match(TIMES);
  const [name, n, unit] = lead ? [lead[3], number(lead[1]), unitOf(lead[2])]
    : times ? [times[1], number(times[2]), unitOf(times[3])]
    : [s, 1, null];
  return { name: capital(name), quantity: n > 0 ? n : 1, unit, amount: !!(lead || times) };
}

// ---------- a whole list, pasted ----------

export interface PastedItem extends Entry { note: string | null }

/** Copied from a chat: "[28/12/2026, 10:15 PM] Aina: susu", "28/12/2026, 10:15 pm - Aina: susu" */
const CHAT = [
  /^\[[^\]]*\d{1,2}[:.]\d{2}[^\]]*\]\s*[^:]{1,60}:\s*/,
  /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[ap]\.?m\.?)?\s+-\s+[^:]{1,60}:\s*/i,
];
/** "- ", "• ", "[ ] ", "1. ", "2) " (but not the 1.5 of "1.5 kg") */
const BULLET = /^(?:[-–—•·▪◦●○‣>✓✔✗☐☑☒]+\s*|\[[ xX]?\]\s*|\(?\d{1,3}[.)](?:\s+|(?=[^\d\s])))+/;
const NOT_ITEMS = /^(https?:\/\/|<.*omitted>$|(image|video|sticker|audio|gif) omitted$|this message was deleted)/i;
const AMOUNT = new RegExp(`^[x×]?\\s*(\\d+(?:\\.\\d+)?)\\s*(${UNIT})?$`, "i");
/** "milk - 2", "ayam: 1 kg" */
const AFTER_DASH = new RegExp(`^(.+?)(?:\\s+[-–—]|\\s*[:=])\\s*[x×]?\\s*(\\d+(?:\\.\\d+)?)\\s*(${UNIT})?$`, "i");
/** "ayam 1kg", "roti 2 bungkus". Not g / l / ml: "sardin 425g" says which size, not how much. */
const TRAILING = new RegExp(`^(.+?)\\s+(\\d+(?:\\.\\d+)?)\\s*(${UNIT})$`, "i");

/** @param known names the household uses already (by itemKey): they keep their spelling, whole */
function parsePasted(raw: string, known: Map<string, string>): PastedItem | null {
  const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s.,;:!-]+|[\s.,;:!-]+$/g, "").slice(0, 120);
  const spelled = (s: string) => known.get(itemKey(s)) ?? capital(s);
  const s = tidy(raw);
  if (!/\p{L}/u.test(s)) return null; // a date, a price, a row of dashes
  if (known.has(itemKey(s))) return { name: spelled(s), quantity: 1, unit: null, amount: false, note: null };

  const entry = parseEntry(s);
  if (known.has(itemKey(entry.name))) return { ...entry, name: spelled(entry.name), note: null };

  // "(2)" is an amount, anything else in brackets is a note: "susu (yang biru)"
  const notes: string[] = [];
  let rest = entry.name.replace(/\(([^()]*)\)/g, (_, inside: string) => {
    const m = entry.amount ? null : inside.trim().match(AMOUNT);
    if (m) Object.assign(entry, { quantity: number(m[1]) || 1, unit: unitOf(m[2]), amount: true });
    else if (inside.trim()) notes.push(inside.trim());
    return " ";
  });
  rest = tidy(rest);
  if (!entry.amount && !known.has(itemKey(rest))) {
    const dash = rest.match(AFTER_DASH);
    const trail = dash ? null : rest.match(TRAILING);
    const m = dash ?? (trail && !["g", "l", "ml"].includes(unitOf(trail[3]) ?? "") ? trail : null);
    if (m) {
      Object.assign(entry, { quantity: number(m[2]) || 1, unit: unitOf(m[3]), amount: true });
      rest = tidy(m[1]);
    }
  }
  // "susu: yang biru"
  const colon = rest.match(/^([^:]{2,}?)\s*:\s+(.+)$/);
  if (colon) { rest = tidy(colon[1]); notes.push(colon[2]); }
  if (!rest) return null;
  return { ...entry, name: spelled(rest), note: notes.join(", ").slice(0, NOTE_MAX) || null };
}

export const NOTE_MAX = 120;

/**
 * Items in a pasted message: one per line, or separated by commas. Bullets, numbering, chat
 * names and times, emojis and headings ("Sayur:") are left out. Repeats become one item.
 */
export function parseList(text: string, known: Known[] = []): PastedItem[] {
  // a name that was merged into another one is written as that one
  const names = new Map(known.flatMap((k) => [k.name, ...(k.aka ?? [])].map((n) => [itemKey(n), k.name] as const)));
  const out: PastedItem[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "").trim();
    for (const c of CHAT) line = line.replace(c, "");
    line = line.replace(/[\p{Extended_Pictographic}\u{1f3fb}-\u{1f3ff}\ufe0f\u20e3]/gu, (c) => ("✓✔☑©®™".includes(c) ? c : " "))
      .replace(/[*~]/g, "").trim().replace(BULLET, "").trim();
    if (!line || NOT_ITEMS.test(line) || /:$/.test(line)) continue;

    line = line.replace(/(\d),(\d)/g, "$1.$2"); // 1,5 kg
    const heading = line.match(/^[^:,]{1,40}:\s+(.*,.*)$/); // "Sayur: bayam, kangkung"
    // commas inside brackets belong to the note
    const parts = (heading?.[1] ?? line).split(/[,;](?![^(]*\))/).map((p) => p.trim()).filter(Boolean);
    const joined: string[] = [];
    for (const p of parts) {
      if (joined.length && AMOUNT.test(p)) joined[joined.length - 1] += ` - ${p}`; // "ayam, 1 kg"
      else joined.push(p);
    }
    for (const p of joined) {
      const item = parsePasted(p, names);
      if (!item) continue;
      const same = out.find((o) => itemKey(o.name) === itemKey(item.name) && (o.unit === item.unit || !item.amount || !o.amount));
      if (!same) { out.push(item); continue; }
      if (item.amount) {
        same.quantity = same.amount ? Math.round((same.quantity + item.quantity) * 1000) / 1000 : item.quantity;
        same.unit = item.unit;
        same.amount = true;
      }
      same.note ??= item.note;
    }
  }
  return out;
}

// ---------- already on the list ----------

type Foldable = Pick<ListItem, "quantity" | "unit" | "note">;

/**
 * An item that's on the list already is never added as a second row. What the row there should
 * change to: the larger amount (the same list pasted twice, or two people adding milk, mustn't
 * double it), and the note if it has none. Empty when there's nothing to change.
 */
export function foldInto(there: Foldable, item: Foldable): Partial<Foldable> {
  const patch: Partial<Foldable> = {};
  if ((there.unit ?? null) === (item.unit ?? null) && Number(item.quantity) > Number(there.quantity)) {
    patch.quantity = Number(item.quantity);
  }
  if (!there.note?.trim() && item.note?.trim()) patch.note = item.note;
  return patch;
}

/**
 * A trip can have bought one item twice (under two names that were merged since): one row for each
 * item, with the amounts added up. In different units they can't be, so both stay.
 */
export function combineSame<T extends Foldable & { name: string }>(items: T[]): T[] {
  const out: T[] = [];
  for (const i of items) {
    const at = out.findIndex((o) => itemKey(o.name) === itemKey(i.name) && (o.unit ?? null) === (i.unit ?? null));
    if (at < 0) { out.push(i); continue; }
    const there = out[at];
    out[at] = {
      ...there, quantity: Math.round((Number(there.quantity) + Number(i.quantity)) * 1000) / 1000,
      note: there.note?.trim() ? there.note : i.note,
    };
  }
  return out;
}
