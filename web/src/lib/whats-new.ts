// What's new: shown as a note on the Lists page until opened or closed, once per person, and kept
// under Settings → How Listify works → What's new.
//
// To announce something, add an entry at the TOP with the day it goes live. That alone brings the
// note back for everyone, and sends a notification to phones that have "New features" on (from
// /api/keep-awake, the next morning or afternoon it runs). Leave it out for small fixes. The
// how-to it links to is in guide.ts.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface Update {
  /** yyyy-mm-dd, each one later than the one below it: also how "seen" is remembered */
  date: string;
  /** the line on the note and the notification */
  summary: string;
  items: { title: string; text: string; howTo: string }[];
}

export const UPDATES: Update[] = [
  {
    date: "2026-12-31",
    summary: "Shopping days and what's running low",
    items: [
      { title: "Shopping day", text: "Pick a day for a list, and everyone is reminded that morning.", howTo: "shopping-day" },
      { title: "Running low?", text: "A list you're planning suggests what you usually buy and may have run out of.", howTo: "running-low" },
      { title: "Month-end summary", text: "At the start of a month, see what the last one came to.", howTo: "month" },
    ],
  },
  {
    date: "2026-12-30",
    summary: "Two receipts for one trip",
    items: [
      { title: "Two receipts for one trip", text: "Paid in two goes? Add both, and the trip adds them up.", howTo: "two-receipts" },
      { title: "Better reading", text: "Econsave receipts are read properly, and so are photos taken at a slant.", howTo: "good-photo" },
    ],
  },
  {
    date: "2026-12-29",
    summary: "Monthly budget, notes and more",
    items: [
      { title: "Monthly budget", text: "Set one on Spending and see what's left.", howTo: "budget" },
      { title: "What a list will cost", text: "An estimate while you plan, from the last prices you paid.", howTo: "estimate" },
      { title: "Notes on items", text: "Say which one to get, such as “the blue packet”.", howTo: "change-items" },
      { title: "Paste a whole list", text: "Turn a WhatsApp message into items.", howTo: "paste-list" },
      { title: "Add items with no signal", text: "They're sent to everyone when the signal is back.", howTo: "no-signal" },
      { title: "Merge items", text: "Join one item saved under two names.", howTo: "merge-items" },
      { title: "Items you didn't buy", text: "Move them to your next list after a trip.", howTo: "not-bought" },
      { title: "Spending without a receipt", text: "Add what you paid in cash, such as at a pasar malam.", howTo: "without-receipt" },
      { title: "Export to Excel", text: "Your spending, items and lists, by month or year.", howTo: "export-file" },
    ],
  },
];

/** Whether an account (its user metadata) has seen the newest update */
export function hasSeen(metadata: Record<string, unknown> | undefined, updates = UPDATES): boolean {
  const seen = metadata?.news_seen;
  return !updates.length || (typeof seen === "string" && seen >= updates[0].date);
}

/** Between 8 am and 9 pm in Malaysia: news about the app is no reason to wake anyone. */
export function isDaytime(now: Date): boolean {
  const hour = (now.getUTCHours() + 8) % 24;
  return hour >= 8 && hour < 21;
}

/** The newest update, or null when the person signed in has seen it. */
export async function unseenUpdate(supabase: SupabaseClient): Promise<Update | null> {
  const { data } = await supabase.auth.getClaims();
  if (hasSeen(data?.claims?.user_metadata)) return null;
  // the sign-in token can be up to an hour behind, so before showing it ask the account itself
  const { data: { user } } = await supabase.auth.getUser();
  return user && !hasSeen(user.user_metadata) ? UPDATES[0] : null;
}
