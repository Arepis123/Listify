"use client";

import { useCallback, useEffect, useRef } from "react";

/** Quiet time after the last change before the household is told (several adds -> one message). */
const SEND_AFTER_MS = 30_000;
/** A list this young with nothing on it when opened counts as just created. */
const NEW_LIST_MS = 15 * 60_000;

type Kind = "added" | "edited" | "removed";

/**
 * Collects what this person changes on a list and tells the rest of the household in one
 * notification: after a pause, when leaving the list, or when the app goes to the background
 * (sent with keepalive so it survives the app closing). Ticks aren't reported.
 */
export function useListActivity(listId: string, createdAt: string, initialCount: number) {
  const pending = useRef<Record<Kind, string[]>>({ added: [], edited: [], removed: [] });
  const isNew = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const send = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const p = pending.current;
    if (!p.added.length && !p.edited.length && !p.removed.length) return;
    const body = JSON.stringify({ created: isNew.current, ...p });
    pending.current = { added: [], edited: [], removed: [] };
    isNew.current = false;
    fetch(`/api/lists/${listId}/activity`, {
      method: "POST", body, keepalive: true, headers: { "content-type": "application/json" },
    }).catch(() => { /* best effort: a missed notification isn't worth retrying */ });
  }, [listId]);

  const record = useCallback((kind: Kind, name: string) => {
    const p = pending.current;
    if (kind === "added" && p.removed.includes(name)) p.removed = p.removed.filter((n) => n !== name); // undo
    else if (kind === "removed" && p.added.includes(name)) p.added = p.added.filter((n) => n !== name); // added then removed: nothing to say
    else if (!p[kind].includes(name)) p[kind].push(name);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(send, SEND_AFTER_MS);
  }, [send]);

  // decided once on opening (not during render): empty and only minutes old means just created
  useEffect(() => {
    isNew.current = initialCount === 0 && Date.now() - new Date(createdAt).getTime() < NEW_LIST_MS;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") send(); };
    document.addEventListener("visibilitychange", onHide);
    return () => { document.removeEventListener("visibilitychange", onHide); send(); }; // leaving the list
  }, [send]);

  return record;
}
