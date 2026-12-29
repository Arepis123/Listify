import { after, NextResponse } from "next/server";
import { deleteOldExports, resumeExports } from "@/lib/export-job";
import { announceUpdate } from "@/lib/push";
import { remindShopping, sendMonthSummaries } from "@/lib/reminders";
import { createAdminClient } from "@/lib/supabase/admin";
import { UPDATES, isDaytime } from "@/lib/whats-new";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called three times a day by Vercel (see vercel.json). Supabase pauses a free project after a
 * week without "a few user requests to the database each day", and a paused one has to be
 * restored by hand: this makes those requests when nobody has opened the app for a while.
 * The daytime runs (about 8 am and 4 pm in Malaysia) also send what's due: shopping-day reminders,
 * and on the 1st last month's spending. Each is sent once, however often this is called.
 * It gives nothing away, so CRON_SECRET is optional; once set in Vercel, only Vercel can call it.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = createAdminClient();
  const results = [];
  for (const table of ["households", "lists", "receipts"]) {
    results.push(await db.from(table).select("*", { count: "exact", head: true }));
  }
  // exports that were cut off with nobody watching, and files past their week
  after(async () => { await deleteOldExports(); await resumeExports(); });
  if (isDaytime(new Date())) {
    after(() => remindShopping(db));
    after(() => sendMonthSummaries(db));
    // a new version went live with something to tell: once per phone, and not at night
    if (UPDATES.length) after(() => announceUpdate(db, UPDATES[0]));
  }
  // and some more tidying: which of these were sent only matters around their own month
  const old = new Date(Date.now() - 62 * 86_400_000).toISOString().slice(0, 10);
  for (const table of ["budget_alerts", "month_summaries"]) results.push(await db.from(table).delete().lt("month", old));

  const failed = results.filter((r) => r.error);
  // shows up in Vercel's logs, and as a failed run there
  if (failed.length) console.error("keep-awake:", failed.map((r) => `${r.status} ${r.error?.message}`).join("; "));
  return NextResponse.json({ ok: !failed.length }, { status: failed.length ? 503 : 200 });
}
