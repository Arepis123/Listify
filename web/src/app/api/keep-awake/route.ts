import { after, NextResponse } from "next/server";
import { deleteOldExports, resumeExports } from "@/lib/export-job";
import { announceUpdate } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import { UPDATES, isDaytime } from "@/lib/whats-new";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called three times a day by Vercel (see vercel.json). Supabase pauses a free project after a
 * week without "a few user requests to the database each day", and a paused one has to be
 * restored by hand: this makes those requests when nobody has opened the app for a while.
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
  // a new version went live with something to tell: once per phone, and not at night
  if (UPDATES.length && isDaytime(new Date())) after(() => announceUpdate(db, UPDATES[0]));
  // and some more tidying: which budget alerts were sent only matters during their own month
  const old = new Date(Date.now() - 62 * 86_400_000).toISOString().slice(0, 10);
  results.push(await db.from("budget_alerts").delete().lt("month", old));

  const failed = results.filter((r) => r.error);
  // shows up in Vercel's logs, and as a failed run there
  if (failed.length) console.error("keep-awake:", failed.map((r) => `${r.status} ${r.error?.message}`).join("; "));
  return NextResponse.json({ ok: !failed.length }, { status: failed.length ? 503 : 200 });
}
