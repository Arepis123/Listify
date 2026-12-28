import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type ExportList, type ExportReceipt, exportSheets } from "@/lib/export";
import { type ExportJob, KEEP_DAYS, type Period, periodRange, rangeFilter } from "@/lib/export-period";
import { exportMessage, notifyUser } from "@/lib/push";
import type { Expense } from "@/lib/spending";
import { createAdminClient } from "@/lib/supabase/admin";
import { toXlsx } from "@/lib/xlsx";

// Making a spreadsheet in the background. The exports table is the queue: a request adds a row
// and the server starts on it right after answering. A job whose server was cut off (Vercel stops
// one after 60 s) is taken up again when the Export page is open, or by the daily keep-awake calls.

const BUCKET = "exports";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** Longer than a server may run, so a job this old isn't being worked on any more */
const STALE_MS = 90_000;
const MAX_ATTEMPTS = 3;
/** Rows a time: Supabase returns at most 1000. Receipts and lists bring their items along. */
const PAGE = 250;

type Job = ExportJob & { user_id: string; attempts: number };

const pathOf = (job: Pick<ExportJob, "id" | "household_id">) => `${job.household_id}/${job.id}.xlsx`;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>;

async function all<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let res = await page(from, from + PAGE - 1);
    if (res.error) res = await page(from, from + PAGE - 1); // a hiccup in a long job: once more
    if (res.error) throw new Error(res.error.message); // half a file is worse than none
    const rows = res.data as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/** The household's rows in a period, for counting (head) or reading. Always filtered by household. */
function tables(db: SupabaseClient, householdId: string, period: Period) {
  const range = periodRange(period);
  return {
    receipts(columns: string, options?: { count: "exact"; head: true }) {
      const q = db.from("receipts").select(columns, options).eq("household_id", householdId).eq("status", "confirmed");
      return range ? q.or(rangeFilter(range, "purchased_at", "confirmed_at")) : q;
    },
    expenses(columns: string, options?: { count: "exact"; head: true }) {
      const q = db.from("expenses").select(columns, options).eq("household_id", householdId);
      return range ? q.gte("spent_on", range.from).lt("spent_on", range.to) : q;
    },
    // a list counts on the day it was finished, like on the Lists page; until then, the day it was made
    lists(columns: string, options?: { count: "exact"; head: true }) {
      const q = db.from("lists").select(columns, options).eq("household_id", householdId);
      return range ? q.or(rangeFilter(range, "completed_at", "created_at", true)) : q;
    },
  };
}

/** Anything at all to export? */
export async function hasData(db: SupabaseClient, householdId: string, period: Period): Promise<boolean> {
  const t = tables(db, householdId, period);
  const head = { count: "exact", head: true } as const;
  const counts = await Promise.all([t.receipts("id", head), t.expenses("id", head), t.lists("id", head)]);
  const failed = counts.find((c) => c.error);
  if (failed) throw new Error(failed.error!.message);
  return counts.some((c) => (c.count ?? 0) > 0);
}

async function makeFile(db: SupabaseClient, householdId: string, period: Period): Promise<Buffer> {
  const t = tables(db, householdId, period);
  const [receipts, expenses, lists, categories] = await Promise.all([
    all<ExportReceipt>((from, to) => t.receipts(`id, list_id, total, store_name, purchased_at, confirmed_at, lists(title, store_name),
        receipt_lines(position, item_name, raw_name, quantity, unit, unit_price, line_total, is_discount, excluded, list_items(category_id))`)
      .order("id").order("position", { referencedTable: "receipt_lines" }).range(from, to)),
    all<Expense>((from, to) => t.expenses("id, amount, place, spent_on, category_id").order("id").range(from, to)),
    all<ExportList>((from, to) => t.lists(`title, status, store_name, created_at, completed_at,
        list_items(name, quantity, unit, note, category_id, checked, line_total, position)`).order("id").range(from, to)),
    all<{ id: string; name: string }>((from, to) => db.from("categories").select("id, name")
      .eq("household_id", householdId).order("id").range(from, to)),
  ]);
  return toXlsx(exportSheets({ receipts, expenses, lists }, new Map(categories.map((c) => [c.id, c.name]))));
}

/** Take a job: only one server gets it, whoever changes `attempts` first. */
async function claim(db: SupabaseClient, id: string): Promise<Job | null> {
  const { data: job } = await db.from("exports").select("*").eq("id", id).in("status", ["waiting", "working"]).maybeSingle();
  if (!job) return null;
  if (job.status === "working" && job.started_at > ago(STALE_MS)) return null; // being worked on
  const { data: mine } = await db.from("exports")
    .update({ status: "working", started_at: new Date().toISOString(), attempts: job.attempts + 1 })
    .eq("id", id).eq("attempts", job.attempts).select("*").maybeSingle();
  return mine as Job | null;
}

async function finish(db: SupabaseClient, job: Job, bytes: number | null) {
  await db.from("exports").update({
    status: bytes ? "ready" : "failed", finished_at: new Date().toISOString(), bytes,
  }).eq("id", job.id);
  const { data: household } = await db.from("households").select("name").eq("id", job.household_id).maybeSingle();
  await notifyUser(db, job.user_id, exportMessage(job, (household?.name as string | undefined) ?? "", !!bytes));
}

/** Make the file for a job and tell whoever asked. Never throws. */
export async function runExport(id: string): Promise<void> {
  const db = createAdminClient();
  const job = await claim(db, id);
  if (!job) return;
  try {
    if (job.attempts > MAX_ATTEMPTS) throw new Error("cut off too many times");
    const file = await makeFile(db, job.household_id, job.period);
    const { error } = await db.storage.from(BUCKET).upload(pathOf(job), file, { contentType: XLSX, upsert: true });
    if (error) throw new Error(error.message);
    await finish(db, job, file.length);
  } catch (e) {
    console.error("export failed", id, e);
    await finish(db, job, null).catch(() => {});
  }
}

/** Take up jobs nobody is working on: started long ago, or never started. */
export async function resumeExports(userId?: string): Promise<void> {
  const db = createAdminClient();
  let q = db.from("exports").select("id")
    .or(`and(status.eq.waiting,created_at.lt.${ago(15_000)}),and(status.eq.working,started_at.lt.${ago(STALE_MS)})`);
  if (userId) q = q.eq("user_id", userId);
  const { data } = await q.order("created_at").limit(5);
  for (const { id } of data ?? []) await runExport(id as string);
}

/** A link to the file that works for five minutes. */
export async function exportLink(job: Pick<ExportJob, "id" | "household_id">, name: string): Promise<string | null> {
  const { data } = await createAdminClient().storage.from(BUCKET).createSignedUrl(pathOf(job), 300, { download: name });
  return data?.signedUrl ?? null;
}

/** Delete files and jobs older than a week, including files whose household or member is gone. */
export async function deleteOldExports(): Promise<void> {
  const db = createAdminClient();
  const old = ago(KEEP_DAYS * 86_400_000);
  const { data: folders } = await db.storage.from(BUCKET).list("", { limit: 1000 });
  for (const { name: folder } of folders ?? []) {
    const { data: files } = await db.storage.from(BUCKET).list(folder, { limit: 1000 });
    const gone = (files ?? []).filter((f) => f.created_at && Date.parse(f.created_at) < Date.parse(old)).map((f) => `${folder}/${f.name}`);
    if (gone.length) await db.storage.from(BUCKET).remove(gone);
  }
  await db.from("exports").delete().lt("created_at", old);
}

/** The household is being deleted: its files go with it. Never throws. */
export async function deleteHouseholdExports(householdId: string): Promise<void> {
  try {
    const store = createAdminClient().storage.from(BUCKET);
    const { data: files } = await store.list(householdId, { limit: 1000 });
    if (files?.length) await store.remove(files.map((f) => `${householdId}/${f.name}`));
  } catch (e) {
    console.error("exports: could not delete household files", e);
  }
}
