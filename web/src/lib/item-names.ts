// Item names as people type them vary: "Apple" one week, "Apples" the next. These helpers treat
// such names as the same item (for price history, spending, and remembered categories / weights)
// and suggest names the household already uses while typing, so one name sticks.
import { dictionaryWords, translations } from "./matching";

/**
 * Singular form of one lower-case word, for comparing only (the result needn't be a real word):
 * apples -> apple, tomatoes -> tomato, berries -> berry, peaches -> peach. Words that merely end in
 * s are left alone where possible (glass, hummus, manis, kiwis stays kiwis; short words stay).
 */
export function singular(w: string): string {
  if (w.length <= 3 || !/[a-z]s$/.test(w)) return w;
  if (/(ss|us|is)$/.test(w)) return w;
  if (/ies$/.test(w) && w.length > 4) return w.slice(0, -3) + "y";
  if (/(oes|ches|shes|xes|zes|sses)$/.test(w)) return w.slice(0, -2);
  return w.slice(0, -1);
}

function words(name: string): string[] {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
}

/**
 * The same key for names that mean the same item: "Apples", "apple ", "APPLE" -> "apple". Names
 * without any Latin letters or numbers ("牛奶") are their own key, not all the same empty one.
 * Must stay identical to item_key() in supabase/migrations/20261229010000_merge_items.sql.
 */
export function itemKey(name: string): string {
  return words(name).map(singular).join(" ") || name.trim().toLowerCase();
}

/** How units are written (English and Malay) -> the short form kept on the list. */
const UNIT_WORDS: Record<string, string> = {
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", g: "g", gm: "g", gram: "g", grams: "g",
  l: "l", litre: "l", litres: "l", liter: "l", liters: "l", ml: "ml",
  pcs: "pcs", pc: "pcs", biji: "pcs", pack: "pack", packs: "pack", pek: "pack", bungkus: "pack", bks: "pack",
  pkt: "pkt", packet: "pkt", packets: "pkt", paket: "pkt",
  btl: "btl", bottle: "btl", bottles: "btl", botol: "btl", tin: "tin", tins: "tin",
};
/** Regex source matching any of them, longest first ("packs" before "pack") */
export const UNIT = Object.keys(UNIT_WORDS).sort((a, b) => b.length - a.length).join("|");

export function unitOf(word: string | undefined): string | null {
  return word ? UNIT_WORDS[word.toLowerCase()] ?? null : null;
}

const LEADING_AMOUNT = new RegExp(`^(\\s*\\d+(?:[.,]\\d+)?\\s*(?:${UNIT})?\\s+)(.*)$`, "i");

/** "2 apples" -> { prefix: "2 ", name: "apples" }: what's typed before the item name (amount). */
export function splitAmount(raw: string): { prefix: string; name: string } {
  const m = raw.match(LEADING_AMOUNT);
  return m ? { prefix: m[1].replace(/^\s+/, ""), name: m[2] } : { prefix: "", name: raw };
}

export interface Known {
  name: string;
  /** how often it was bought / listed: more first */
  count: number;
  /** names that were merged into it (Prices → Merge items): typing one still finds it */
  aka?: string[];
}

/** Names from history, one per item (same key), keeping the spelling used most. */
export function knownNames(names: string[]): Known[] {
  const byKey = new Map<string, Map<string, number>>();
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const k = itemKey(name);
    if (!k) continue;
    const spellings = byKey.get(k) ?? new Map<string, number>();
    spellings.set(name, (spellings.get(name) ?? 0) + 1);
    byKey.set(k, spellings);
  }
  return [...byKey.values()].map((spellings) => {
    const [name] = [...spellings.entries()].sort((a, b) => b[1] - a[1])[0];
    return { name, count: [...spellings.values()].reduce((s, n) => s + n, 0) };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** A merge made in Prices → Merge items: from_name is now called to_name. */
export interface Merge { from_key: string; from_name: string; to_name: string }

/** Known names with the names merged into each. A kept name that wasn't used lately is added. */
export function withMerged(known: Known[], merges: Merge[]): Known[] {
  const byKey = new Map(known.map((k) => [itemKey(k.name), { ...k }]));
  for (const m of merges) {
    const key = itemKey(m.to_name);
    const k = byKey.get(key) ?? { name: m.to_name, count: 0 };
    byKey.set(key, { ...k, aka: [...(k.aka ?? []), m.from_name] });
  }
  return [...byKey.values()];
}

/** The name something goes by now: what it was merged into, or else the name itself. */
export function currentName(name: string, known: Known[]): string {
  const key = itemKey(name);
  return known.find((k) => k.aka?.some((a) => itemKey(a) === key))?.name ?? name;
}

export interface Suggestion {
  name: string;
  /** already on this list (by key) */
  onList: boolean;
  /** what was typed is this name, which was merged into `name` */
  aka?: string;
}

/**
 * Up to `limit` known names for what's being typed. Every typed word must match the start of a
 * word in the name (singular/plural alike), or, for a whole Malay/English word, its translation:
 * "appl" / "apples" / "epal" all find "Apples"; "sauce" finds "Kimball Tomato Sauce".
 * Names starting with what's typed come first, then the most used. A name that was merged into
 * another finds that one.
 */
export function suggest(typed: string, known: Known[], onListKeys: Set<string>, limit = 5): Suggestion[] {
  const q = words(splitAmount(typed).name);
  if (!q.length || q.join("").length < 2) return [];
  const typedKey = itemKey(splitAmount(typed).name);
  const typedText = splitAmount(typed).name.trim().toLowerCase();

  // for each typed word: the word itself plus translations of dictionary words it starts
  const alts = q.map((t) => {
    const out = new Set([t, singular(t)]);
    if (t.length >= 3) for (const d of dictionaryWords(t)) for (const tr of translations(d)) out.add(singular(tr));
    return [...out];
  });

  /** How well a name fits (0 best), or null when it doesn't. */
  const rankOf = (name: string): number | null => {
    const nw = words(name);
    const nws = nw.map(singular);
    let direct = true;
    const ok = q.every((t, i) => {
      if (nw.some((w) => w.startsWith(t)) || nws.some((w) => w.startsWith(singular(t)))) return true;
      direct = false;
      return alts[i].some((a) => nws.includes(a));
    });
    if (!ok) return null;
    return itemKey(name) === typedKey ? 0 // "apple" typed, "Apples" known: the one to pick
      : direct && nw[0].startsWith(q[0]) ? 1
      : direct ? 2
      : 3; // found through a translation
  };

  const scored: { s: Suggestion; rank: number; count: number }[] = [];
  for (const k of known) {
    if (k.name.toLowerCase() === typedText) continue; // exactly what's typed: nothing to suggest
    let rank = rankOf(k.name);
    let aka: string | undefined;
    for (const a of k.aka ?? []) {
      const r = rankOf(a);
      if (r !== null && (rank === null || r < rank)) { rank = r; aka = a; }
    }
    if (rank === null) continue;
    scored.push({ s: { name: k.name, onList: onListKeys.has(itemKey(k.name)), ...(aka ? { aka } : {}) }, rank, count: k.count });
  }
  return scored
    .sort((a, b) => a.rank - b.rank || b.count - a.count || a.s.name.localeCompare(b.s.name))
    .slice(0, limit)
    .map((x) => x.s);
}
