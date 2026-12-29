// Text of the "receipt ready" notification. Kept apart from the sending (push.ts, server-only)
// so it can be tested on its own.
import { money, moneyShort } from "@/lib/format";
import { periodLabel } from "@/lib/export-period";
import { monthText } from "@/lib/month-note";
import { monthLabel } from "@/lib/spending";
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
  const url = r.list_id ? `/lists/${r.list_id}/receipt?r=${r.id}` : "/";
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

/** What changed on a list in one go (sent after a pause, so several adds become one message). */
export interface ListActivity {
  /** the list was just created (its first items) */
  created?: boolean;
  added: string[];
  edited: string[];
  removed: string[];
}

/** "Two items", "Eggs, Bread and 3 more" */
function some(names: string[]): string {
  const uniq = [...new Set(names)];
  if (uniq.length <= 2) return uniq.join(" and ");
  return `${uniq.slice(0, 2).join(", ")} and ${uniq.length - 2} more`;
}

/**
 * "Hafiz added Eggs, Bread and 3 more" on a list. Tagged per list, so a newer message about the
 * same list replaces the older one instead of stacking up.
 */
export function listMessage(list: { id: string; title: string }, who: string, a: ListActivity): PushMessage | null {
  const parts: string[] = [];
  if (a.added.length) parts.push(`added ${some(a.added)}`);
  if (a.edited.length) parts.push(`changed ${some(a.edited)}`);
  if (a.removed.length) parts.push(`removed ${some(a.removed)}`);
  if (!parts.length && !a.created) return null;
  const name = who.trim() || "Someone";
  const body = a.created
    ? `${name} started a new list${a.added.length ? `: ${some(a.added)}` : ""}`
    : `${name} ${parts.join(", ")}`;
  return { title: list.title, body, url: `/lists/${list.id}`, tag: `list-${list.id}` };
}

/** For whoever asked for a spreadsheet: it's ready, or couldn't be made. */
export function exportMessage(job: { id: string; period: string }, household: string, ok: boolean): PushMessage {
  const what = [household.trim(), periodLabel(job.period)].filter(Boolean).join(" · ");
  return {
    title: ok ? "Your spreadsheet is ready" : "Couldn't make your spreadsheet",
    body: ok ? what : `${what}. Tap to try again.`,
    url: "/settings/export", tag: `export-${job.id}`,
  };
}

/** The app itself has something new (lib/whats-new.ts). */
export function updateMessage(update: { date: string; summary: string }): PushMessage {
  return {
    title: "What's new in Listify", body: update.summary,
    url: "/settings/guide/whats-new", tag: `update-${update.date}`,
  };
}

/** The morning of a list's shopping day. */
export function shopMessage(list: { id: string; title: string; store: string | null; items: number }): PushMessage {
  const items = list.items ? `${list.items} item${list.items === 1 ? "" : "s"}` : "nothing on it yet";
  return {
    title: "Shopping today", body: [list.title, items, list.store?.trim()].filter(Boolean).join(" · "),
    url: `/lists/${list.id}`, tag: `shop-${list.id}`,
  };
}

/** Opens Spending for this household, also when the phone is showing another one. */
const spendingUrl = (householdId: string, month: string) => `/spending?m=${month}&h=${householdId}`;

/** On the 1st: what last month came to, against the budget or else the month before. */
export function monthSummaryMessage(household: { id: string; name: string }, m: {
  month: string; spent: number; budget: number | null;
  /** spent the month before; 0 when nothing was */
  before: number;
  top: { name: string; amount: number } | null;
}): PushMessage {
  const { title, compared } = monthText(m);
  const parts = compared ? [compared] : [];
  if (m.top) parts.push(`Most went on ${m.top.name}: ${money(m.top.amount)}.`);
  if (!parts.length) parts.push("Tap to see where it went.");
  return {
    title,
    body: `${household.name.trim() ? `${household.name.trim()}: ` : ""}${parts.join(" ")}`,
    url: spendingUrl(household.id, m.month), tag: `month-${m.month}-${household.id}`,
  };
}

/**
 * "Close to December's budget" / "Over December's budget". `push` names the household (someone can
 * be in several); `own` is for the person who just added the spending, who is looking at it.
 */
export function budgetMessage(household: { id: string; name: string },
  b: { month: string; spent: number; budget: number; daysLeft: string }): { push: PushMessage; own: string } {
  const month = monthLabel(b.month, "full");
  const left = Math.round((b.budget - b.spent) * 100) / 100;
  const title = left < 0 ? `Over ${month}'s budget` : left === 0 ? `${month}'s budget is used up` : `Close to ${month}'s budget`;
  const own = left < 0
    ? `${money(b.spent)} spent, ${money(-left)} over ${moneyShort(b.budget)}.`
    : left === 0 ? `${money(b.spent)} spent, ${b.daysLeft}.`
    : `${money(left)} left of ${moneyShort(b.budget)}, ${b.daysLeft}.`;
  return {
    push: {
      title, body: `${household.name.trim() ? `${household.name.trim()}: ` : ""}${own}`,
      url: spendingUrl(household.id, b.month), tag: `budget-${household.id}`,
    },
    own,
  };
}
