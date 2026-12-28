import { NextResponse } from "next/server";
import { exportLink } from "@/lib/export-job";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Where to download a finished spreadsheet: { url, name }. The link works for five minutes. */
export async function GET(_req: Request, ctx: RouteContext<"/api/export/[id]">) {
  const { id } = await ctx.params;
  // row-level security: only whoever asked for it, and only while they're in the household
  const { data: job } = await (await createClient()).from("exports")
    .select("id, household_id, period, households(name)").eq("id", id).eq("status", "ready").maybeSingle();
  if (!job) return NextResponse.json({ error: "not found" }, { status: 404 });
  const household = (job.households as unknown as { name: string } | null)?.name ?? "";
  const slug = household.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const name = `${["listify", slug, job.period].filter(Boolean).join("-")}.xlsx`;
  const url = await exportLink({ id: job.id, household_id: job.household_id }, name);
  return url ? NextResponse.json({ url, name }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
