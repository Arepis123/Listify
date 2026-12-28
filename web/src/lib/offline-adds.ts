// Items added while the phone has no signal. Like ticks (offline-ticks.ts) they are kept on this
// phone, shown on the list straight away, and sent to Supabase once the connection is back. Each
// keeps its whole row, so ticking or changing one before it's sent just changes the row.
import type { ListItem } from "./types";

/** item id -> the row still waiting to be saved, oldest first */
export type PendingAdds = Record<string, ListItem>;

const key = (listId: string) => `listify:adds:${listId}`;

export function loadAdds(listId: string): PendingAdds {
  try {
    const raw = localStorage.getItem(key(listId));
    return raw ? (JSON.parse(raw) as PendingAdds) : {};
  } catch {
    return {};
  }
}

export function saveAdds(listId: string, adds: PendingAdds): void {
  try {
    if (Object.keys(adds).length) localStorage.setItem(key(listId), JSON.stringify(adds));
    else localStorage.removeItem(key(listId));
  } catch {
    // private mode / storage full: they're still sent while the page stays open
  }
}

/** Server rows plus the ones this phone hasn't sent yet (its own copy wins). */
export function withAdds(items: ListItem[], adds: PendingAdds): ListItem[] {
  if (!Object.keys(adds).length) return items;
  const there = new Set(items.map((i) => i.id));
  return [...items.map((i) => adds[i.id] ?? i), ...Object.values(adds).filter((a) => !there.has(a.id))];
}

/** "2 new items and 1 tick" */
export function changesText(items: number, ticks: number): string {
  const n = (count: number, what: string) => (count ? `${count} ${what}${count === 1 ? "" : "s"}` : "");
  return [n(items, "new item"), n(ticks, "tick")].filter(Boolean).join(" and ");
}
