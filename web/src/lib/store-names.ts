// Store names from receipts. The reader returns the top lines as printed ("LOTUS'S STORES
// (MALAYSIA) SDN BHD", "JIMART SUPERMARKET SDN BHD (123456-A)"); people want "Lotus's" and
// "Jimart". In order: a correction this household made before, a store it already uses that
// appears in the header, else the printed name tidied.

/** Same text, same key: "JIMART  SUPERMARKET" and "Jimart Supermarket" -> "jimart supermarket". */
export function storeKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// company-registration words that aren't part of what people call the store
const NOISE = new Set([
  "sdn", "bhd", "berhad", "plt", "stores", "store", "holdings", "holding", "malaysia", "msia", "m",
  "trading", "retail", "corporation", "corp", "industries", "inc", "ltd", "llp",
]);
// short words that are still words, not acronyms like AEON / NSK
const SHORT_WORDS = new Set(["the", "and", "of", "mini", "mart", "shop", "co", "food", "mall", "baru", "jaya", "maju", "raya", "kedai", "pasar", "one", "two", "my"]);

function titleWord(w: string, i: number): string {
  const letters = w.replace(/[^A-Za-z]/g, "");
  // Keep acronyms in capitals: no vowels (NSK, KK), or a short first word, which is usually
  // the brand (AEON). Ordinary words get normal capitals ("CITY" -> "City").
  const acronym = letters.length > 0 && letters === letters.toUpperCase() && !SHORT_WORDS.has(letters.toLowerCase())
    && (!/[AEIOU]/.test(letters) || (i === 0 && letters.length <= 4));
  if (acronym) return w;
  return w.toLowerCase().replace(/^[a-z]/, (c) => c.toUpperCase()); // "LOTUS'S" -> "Lotus's"
}

/** "LOTUS'S STORES (MALAYSIA) SDN BHD" -> "Lotus's"; "99 SPEEDMART SDN. BHD." -> "99 Speedmart". */
export function tidyStoreName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const words = raw
    .replace(/\([^)]*\)/g, " ") // (MALAYSIA), (123456-A)
    .replace(/[|*#=_~]+/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[.,:;-]+|[.,:;-]+$/g, ""))
    .filter((w) => w && !NOISE.has(w.toLowerCase().replace(/\./g, "")));
  const name = words.map((w, i) => titleWord(w, i)).join(" ").slice(0, 40).trim();
  return name.length >= 2 ? name : null;
}

/** Does the line contain the store's words, in order (whole words)? */
function contains(line: string, store: string): boolean {
  const l = ` ${storeKey(line)} `;
  const s = storeKey(store);
  return s.length >= 2 && l.includes(` ${s} `);
}

/**
 * The store for a receipt, and the printed line it came from (remembered with the receipt, so a
 * correction on review can be learned against it).
 * @param header the receipt's top lines (newer readers); else just its store line
 * @param known stores this household uses, most used first
 * @param aliases storeKey(printed line) -> store name, learned from corrections
 */
export function pickStore(
  ocr: { store_name: string | null; header?: string[] | null },
  known: string[],
  aliases: Map<string, string>,
): { name: string | null; raw: string | null } {
  const lines = ocr.header?.length ? ocr.header : ocr.store_name ? [ocr.store_name] : [];
  for (const line of lines) {
    const learned = aliases.get(storeKey(line));
    if (learned) return { name: learned, raw: line };
  }
  // the longest match wins ("Jaya Grocer" over "Jaya")
  const byLength = [...known].sort((a, b) => storeKey(b).length - storeKey(a).length);
  for (const line of lines) {
    const hit = byLength.find((s) => contains(line, s));
    if (hit) return { name: hit, raw: line };
  }
  return { name: tidyStoreName(ocr.store_name), raw: ocr.store_name };
}
