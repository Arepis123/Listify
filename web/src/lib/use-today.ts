import { useSyncExternalStore } from "react";
import { localDate } from "./spending";

function subscribe(changed: () => void) {
  document.addEventListener("visibilitychange", changed);
  return () => document.removeEventListener("visibilitychange", changed);
}

/**
 * Today (yyyy-mm-dd, Malaysian time), so "Tomorrow" turns into "Today" on a page that was saved
 * for offline use, or left open overnight.
 * @param initial today on the server, for a page that's rendered there first
 */
export function useToday(initial = ""): string {
  return useSyncExternalStore(subscribe, () => localDate(new Date().toISOString()), () => initial);
}
