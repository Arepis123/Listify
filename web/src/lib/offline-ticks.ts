// Ticks made while the phone has no signal (common inside supermarkets). They are kept on this
// phone, shown as ticked straight away, and sent to Supabase once the connection is back — even
// if the app was closed and reopened in between.
import type { ListItem } from "./types";

export type Tick = Pick<ListItem, "checked" | "checked_by" | "checked_at">;
/** item id -> the tick state still waiting to be saved */
export type PendingTicks = Record<string, Tick>;

const key = (listId: string) => `listify:ticks:${listId}`;

export function loadPending(listId: string): PendingTicks {
  try {
    const raw = localStorage.getItem(key(listId));
    return raw ? (JSON.parse(raw) as PendingTicks) : {};
  } catch {
    return {};
  }
}

export function savePending(listId: string, pending: PendingTicks): void {
  try {
    if (Object.keys(pending).length) localStorage.setItem(key(listId), JSON.stringify(pending));
    else localStorage.removeItem(key(listId));
  } catch {
    // private mode / storage full: ticks still work while the page stays open
  }
}

/** Server rows with this phone's unsent ticks laid over them (unsent ticks are newer). */
export function withPending(items: ListItem[], pending: PendingTicks): ListItem[] {
  if (!Object.keys(pending).length) return items;
  return items.map((i) => (pending[i.id] ? { ...i, ...pending[i.id] } : i));
}

export function sameTick(a: Tick | undefined, b: Tick | undefined): boolean {
  return !!a && !!b && a.checked === b.checked && a.checked_by === b.checked_by && a.checked_at === b.checked_at;
}

/**
 * True when a change should be kept and tried again: the request never reached the server (no
 * signal, captive Wi-Fi, timed out; supabase-js reports those with status 0), the server was in
 * trouble, or the sign-in had expired and couldn't be renewed yet. False when it was refused.
 */
export function isNetworkFailure(result: { status: number; error: unknown }): boolean {
  if (!result.error) return false;
  const { status } = result;
  return status === 0 || status === 401 || status === 408 || status === 429 || status >= 500
    || (typeof navigator !== "undefined" && !navigator.onLine);
}

