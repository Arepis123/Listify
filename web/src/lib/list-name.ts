// Name for a list created without one: "Groceries 3 Dec 26", then "Groceries 3 Dec 26 - 2", "- 3"…
// for more lists the same day (in the same household).

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Groceries 3 Dec 26", by the date in Malaysia (the server runs in UTC) */
export function defaultListBase(now: Date = new Date()): string {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now).split("-").map(Number);
  return `Groceries ${d} ${MONTHS[m - 1]} ${String(y % 100).padStart(2, "0")}`;
}

/** The first free name: the base itself, else the lowest "base - n" (n ≥ 2) not taken. */
export function uniqueListName(base: string, existing: string[]): string {
  const taken = new Set(existing.map((t) => t.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const name = `${base} - ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}
