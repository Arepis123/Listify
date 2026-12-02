// Text of the "receipt ready" notification. Kept apart from the sending (push.ts, server-only)
// so it can be tested on its own.
import { money } from "@/lib/format";
import type { Receipt } from "@/lib/types";

/** What the service worker shows (public/sw.js, "push" event). */
export interface PushMessage {
  title: string;
  body: string;
  /** page opened when the notification is tapped */
  url: string;
  /** a newer notification with the same tag replaces the older one */
  tag: string;
}

/** Shown on the receipt notification. Kept apart from the sending so it can be tested. */
export function receiptMessage(
  r: Pick<Receipt, "id" | "list_id" | "store_name" | "total">,
  outcome: { ok: true; lines: number } | { ok: false },
  listTitle: string | null,
): PushMessage {
  const url = r.list_id ? `/lists/${r.list_id}/receipt` : "/";
  const tag = `receipt-${r.id}`;
  if (!outcome.ok) {
    return {
      title: "Couldn't read the receipt",
      body: `${listTitle ? `${listTitle}: ` : ""}tap to try again or take a clearer photo.`,
      url, tag,
    };
  }
  const parts = [
    listTitle,
    r.store_name?.trim() || null,
    `${outcome.lines} item${outcome.lines === 1 ? "" : "s"}`,
    r.total != null ? money(Number(r.total)) : null,
  ].filter(Boolean);
  return { title: "Receipt ready to review", body: parts.join(" · "), url, tag };
}
