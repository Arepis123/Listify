/**
 * Match abbreviated receipt text ("DUTCH LADY FULL CRM 1L") to the names the
 * household typed into their list ("Full cream milk").
 *
 * Signals, strongest first:
 *  1. learned aliases (confirmed on an earlier receipt)
 *  2. token similarity with abbreviation + prefix awareness
 *  3. a small Malay <-> English grocery dictionary
 */

/** Must stay identical to the SQL in confirm_receipt(). */
export function receiptKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]+/g, " ").toLowerCase();
}

const SYNONYMS: Record<string, string[]> = {
  telur: ["egg", "eggs"],
  susu: ["milk"],
  roti: ["bread"],
  gula: ["sugar"],
  beras: ["rice"],
  nasi: ["rice"],
  minyak: ["oil"],
  ayam: ["chicken"],
  ikan: ["fish"],
  udang: ["prawn", "prawns", "shrimp"],
  daging: ["beef", "meat"],
  bawang: ["onion", "onions"],
  tepung: ["flour"],
  garam: ["salt"],
  sabun: ["soap"],
  kopi: ["coffee"],
  teh: ["tea"],
  sayur: ["vegetable", "vegetables", "veg"],
  pisang: ["banana", "bananas"],
  epal: ["apple", "apples"],
  oren: ["orange", "oranges"],
  air: ["water"],
  mee: ["noodle", "noodles"],
  mi: ["noodle", "noodles"],
  kicap: ["soy", "sauce"],
  sos: ["sauce"],
  cili: ["chili", "chilli"],
  lada: ["pepper"],
  kentang: ["potato", "potatoes"],
  tomato: ["tomatoes"],
  mentega: ["butter"],
  keju: ["cheese"],
  tisu: ["tissue", "tissues"],
  ubat: ["medicine"],
  pencuci: ["detergent", "cleaner"],
  cream: ["crm"],
  fresh: ["frsh"],
  chocolate: ["choc", "coklat"],
  coklat: ["chocolate", "choc"],
};
// Common Malaysian brands -> what they are, so "GARDENIA 400G" finds "Bread"
const BRANDS: Record<string, string[]> = {
  gardenia: ["bread", "roti"],
  massimo: ["bread", "roti"],
  high5: ["bread", "roti"],
  dutch: ["milk", "susu"],
  farmfresh: ["milk", "susu"],
  goodday: ["milk", "susu"],
  milo: ["chocolate", "coklat"],
  maggi: ["noodle", "noodles", "mee"],
  mamee: ["noodle", "noodles", "mee"],
  adabi: ["curry", "kari"],
  knife: ["oil", "minyak"],
  buruh: ["oil", "minyak"],
  dynamo: ["detergent", "pencuci"],
  breeze: ["detergent", "pencuci"],
  dettol: ["soap", "sabun"],
  colgate: ["toothpaste"],
  darlie: ["toothpaste"],
  cutie: ["tissue", "tisu"],
  premier: ["tissue", "tisu"],
};
for (const [k, vs] of Object.entries(BRANDS)) (SYNONYMS[k] ??= []).push(...vs);

// make the dictionary symmetric
for (const [k, vs] of Object.entries(SYNONYMS)) {
  for (const v of vs) {
    const back = (SYNONYMS[v] ??= []);
    if (!back.includes(k)) back.push(k);
  }
}

/** Other words for the same thing: Malay <-> English ("epal" -> apple, apples) and brands. */
export function translations(word: string): string[] {
  return SYNONYMS[word.toLowerCase()] ?? [];
}

/** Dictionary words starting with `prefix` (to translate a word that's still being typed). */
export function dictionaryWords(prefix: string): string[] {
  const p = prefix.toLowerCase();
  return Object.keys(SYNONYMS).filter((w) => w.startsWith(p));
}

const SIZE_TOKEN = /^\d+(?:[.,]\d+)?(?:g|gm|kg|ml|l|ltr|s|pcs|pc|x)?$/;
const STOP = new Set(["the", "a", "of", "and", "dan", "with", "fresh", "pack", "pkt", "btl", "ea"]);

function tokens(s: string): string[] {
  return receiptKey(s)
    .split(" ")
    .filter((t) => t.length > 0 && !SIZE_TOKEN.test(t) && !STOP.has(t));
}

function skeleton(t: string): string {
  // consonant skeleton: "cream" -> "crm", "chocolate" -> "chclt"
  return t[0] + t.slice(1).replace(/[aeiou]/g, "");
}

function bigrams(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

function dice(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const A = bigrams(a);
  const B = new Map<string, number>();
  for (const g of bigrams(b)) B.set(g, (B.get(g) ?? 0) + 1);
  let hit = 0;
  for (const g of A) {
    const n = B.get(g) ?? 0;
    if (n > 0) {
      hit++;
      B.set(g, n - 1);
    }
  }
  return (2 * hit) / (A.length + bigrams(b).length);
}

function baseSim(a: string, b: string): number {
  if (a === b) return 1;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 3 && long.startsWith(short)) return 0.9;
  if (short.length >= 2 && short[0] === long[0]) {
    // abbreviation: CRM ~ cream, BRD ~ bread
    const sk = skeleton(long);
    if (sk === short || (short.length >= 3 && sk.startsWith(short))) return 0.85;
  }
  return dice(a, b) * 0.8;
}

/** Similarity of two words, also trying translations / brand meanings of each. */
function tokenSim(a: string, b: string): number {
  let best = baseSim(a, b);
  if (best === 1) return 1;
  // OCR often glues words ("TELURGRED"), so prefix rules apply to synonyms too
  for (const s of SYNONYMS[a] ?? []) best = Math.max(best, 0.95 * baseSim(s, b));
  for (const s of SYNONYMS[b] ?? []) best = Math.max(best, 0.95 * baseSim(a, s));
  return best;
}

function coverage(from: string[], to: string[]): number {
  if (from.length === 0 || to.length === 0) return 0;
  let sum = 0;
  for (const f of from) {
    let best = 0;
    for (const t of to) best = Math.max(best, tokenSim(f, t));
    sum += best;
  }
  return sum / from.length;
}

export function score(itemName: string, receiptName: string): number {
  const it = tokens(itemName);
  const rt = tokens(receiptName);
  // how much of what the user typed appears on the receipt matters most;
  // receipts carry brand names the user never typed, so weight that side less
  return 0.75 * coverage(it, rt) + 0.25 * coverage(rt, it);
}

export function prettify(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export interface MatchInput {
  lines: { raw_name: string; is_discount: boolean }[];
  /** aka: names merged into the item. A receipt that says "AYDAN" is still the "Susu formula" they became */
  items: {
    id: string; name: string; aka?: string[];
    /** receiptKey()s it was bought under on the trip's other receipts: only the same product is it again */
    boughtAs?: string[];
  }[];
  aliases: Map<string, string>; // receiptKey -> item_name
  /**
   * Names the household already uses. A line that isn't on the list (and has no learned alias)
   * starts out named after the closest one if it's a confident match ("BAWANG MER" -> "Bawang
   * merah"), instead of the receipt's own abbreviation.
   */
  known?: string[];
}

/** How sure a name guess for an unlisted line must be (0.8 keeps "LOTUSS CHO" from becoming Milo). */
export const NAME_GUESS_THRESHOLD = 0.8;

export interface MatchResult {
  matched_item_id: string | null;
  match_score: number | null;
  item_name: string;
}

export const MATCH_THRESHOLD = 0.5;

function guessName(raw: string, known: string[]): string | null {
  let best: string | null = null;
  let bestScore = NAME_GUESS_THRESHOLD;
  for (const k of known) {
    const s = score(k, raw);
    if (s > bestScore || (best === null && s === bestScore)) { best = k; bestScore = s; }
  }
  return best;
}

/** Greedy one-to-one assignment of receipt lines to list items. */
export function matchLines({ lines, items, aliases, known = [] }: MatchInput): MatchResult[] {
  const results: MatchResult[] = lines.map((l) => ({
    matched_item_id: null,
    match_score: null,
    item_name: aliases.get(receiptKey(l.raw_name)) ?? (l.is_discount ? null : guessName(l.raw_name, known)) ?? prettify(l.raw_name),
  }));

  const pairs: { li: number; ii: number; s: number }[] = [];
  lines.forEach((line, li) => {
    if (line.is_discount) return;
    const alias = aliases.get(receiptKey(line.raw_name));
    items.forEach((item, ii) => {
      if (item.boughtAs?.length) {
        if (item.boughtAs.includes(receiptKey(line.raw_name))) pairs.push({ li, ii, s: 1 });
        return;
      }
      const names = [item.name, ...(item.aka ?? [])];
      let s = Math.max(...names.map((n) => score(n, line.raw_name)));
      if (alias) {
        if (alias.toLowerCase() === item.name.toLowerCase()) s = 1;
        else s = Math.max(s, ...names.map((n) => score(n, alias)));
      }
      if (s >= MATCH_THRESHOLD) pairs.push({ li, ii, s });
    });
  });

  pairs.sort((a, b) => b.s - a.s);
  const usedLine = new Set<number>();
  const usedItem = new Set<number>();
  for (const p of pairs) {
    if (usedLine.has(p.li) || usedItem.has(p.ii)) continue;
    usedLine.add(p.li);
    usedItem.add(p.ii);
    results[p.li] = {
      matched_item_id: items[p.ii].id,
      match_score: Math.round(p.s * 100) / 100,
      item_name: items[p.ii].name,
    };
  }
  return results;
}
