import { after, NextResponse } from "next/server";
import { hasData, resumeExports, runExport } from "@/lib/export-job";
import { EXPORT_COLUMNS, isPeriod, periodLabel } from "@/lib/export-period";
import { requireHousehold } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
// also how long the work after the answer may take
export const maxDuration = 60;

async function signedIn(): Promise<string | null> {
  const { data: claims } = await (await createClient()).auth.getClaims();
  return claims?.claims?.sub ?? null;
}
// answered here, not by requireHousehold()'s redirect, which fetch() would follow to a web page
const unauthorized = () => NextResponse.json({ error: "Sign in again" }, { status: 401 });

/** Ask for a spreadsheet of the household being shown: { period }. It's made after answering. */
export async function POST(req: Request) {
  if (!(await signedIn())) return unauthorized();
  const { supabase, household, userId } = await requireHousehold();
  const period = ((await req.json().catch(() => null)) as { period?: unknown } | null)?.period;
  if (!isPeriod(period)) return NextResponse.json({ error: "Pick a year or month" }, { status: 400 });

  try {
    if (!(await hasData(supabase, household.id, period))) {
      return NextResponse.json({ error: period === "all" ? "There's nothing to export yet." : `There's nothing in ${periodLabel(period)}.` }, { status: 404 });
    }
    const { data, error } = await supabase.from("exports").insert({ household_id: household.id, period }).select(EXPORT_COLUMNS).single();
    if (error?.code === "23505") { // the same one is being made already
      const { data: running } = await supabase.from("exports").select(EXPORT_COLUMNS).eq("user_id", userId)
        .eq("household_id", household.id).eq("period", period).in("status", ["waiting", "working"]).maybeSingle();
      return NextResponse.json({ export: running });
    }
    if (error) throw new Error(error.message);
    after(() => runExport(data.id));
    return NextResponse.json({ export: data });
  } catch (e) {
    console.error("export: could not start", e);
    return NextResponse.json({ error: "Couldn't start the export. Try again." }, { status: 500 });
  }
}

/** This person's exports, newest first. The page asks while one is being made. */
export async function GET() {
  const userId = await signedIn();
  if (!userId) return unauthorized();
  const { data, error } = await (await createClient()).from("exports").select(EXPORT_COLUMNS)
    .order("created_at", { ascending: false }).limit(20);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (data.some((e) => e.status === "waiting" || e.status === "working")) after(() => resumeExports(userId));
  return NextResponse.json({ exports: data });
}
