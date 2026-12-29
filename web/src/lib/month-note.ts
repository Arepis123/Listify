// What last month came to: the words, shared by the notification on the 1st and the note on the
// Lists page, and who has seen the note (kept on the account, like "What's new").
import { money, moneyShort } from "./format";
import { addMonths, monthLabel } from "./spending";

/** The note is shown for the first week of a month. */
const NOTE_DAYS = 7;

/** The month (yyyy-mm) to tell about on a day (yyyy-mm-dd), or null later in the month. */
export function noteMonth(today: string): string | null {
  return Number(today.slice(8)) <= NOTE_DAYS ? addMonths(today.slice(0, 7), -1) : null;
}

/** "RM 820.00 spent in December", and how that compares: with the budget, or else the month before. */
export function monthText(m: {
  month: string; spent: number; budget: number | null;
  /** spent the month before; 0 when nothing was */
  before: number;
}): { title: string; compared: string | null } {
  const gap = (a: number, b: number) => Math.round((a - b) * 100) / 100;
  let compared: string | null = null;
  if (m.budget !== null) {
    const left = gap(m.budget, m.spent);
    compared = left === 0 ? `Exactly the budget of ${moneyShort(m.budget)}.`
      : `${money(Math.abs(left))} ${left > 0 ? "under" : "over"} the budget of ${moneyShort(m.budget)}.`;
  } else if (m.before > 0) {
    const more = gap(m.spent, m.before);
    const last = monthLabel(addMonths(m.month, -1), "full");
    compared = more === 0 ? `The same as ${last}.` : `${money(Math.abs(more))} ${more > 0 ? "more" : "less"} than ${last}.`;
  }
  return { title: `${money(m.spent)} spent in ${monthLabel(m.month, "full")}`, compared };
}

type Metadata = Record<string, unknown> | undefined;

/** The households whose note for this month was seen. People can change their own metadata, so nothing is assumed. */
function seenIn(metadata: Metadata, month: string): string[] {
  const seen = metadata?.month_seen as { month?: unknown; households?: unknown } | null | undefined;
  return seen?.month === month && Array.isArray(seen.households) ? seen.households.filter((h) => typeof h === "string") : [];
}

export function hasSeenMonth(metadata: Metadata, month: string, householdId: string): boolean {
  return seenIn(metadata, month).includes(householdId);
}

/** What to save on the account once it's seen. Only the latest month is kept. */
export function monthSeen(metadata: Metadata, month: string, householdId: string) {
  return { month_seen: { month, households: [...new Set([...seenIn(metadata, month), householdId])] } };
}
