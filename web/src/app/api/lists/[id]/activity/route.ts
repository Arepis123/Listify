import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { listMessage, notifyHousehold } from "@/lib/push";
import type { ListActivity } from "@/lib/push-message";

export const dynamic = "force-dynamic";

const names = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((n): n is string => typeof n === "string" && n.trim() !== "").map((n) => n.trim().slice(0, 120)).slice(0, 50) : [];

/**
 * The list page reports what this person just changed (batched, after a pause or when leaving
 * the list); everyone else in the household who wants list notifications is told. Sent with
 * keepalive, so it still arrives when the app is being closed.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/lists/[id]/activity">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // row-level security: only a member of the list's household can read it
  const { data: list } = await supabase.from("lists").select("id, title, household_id").eq("id", id).maybeSingle();
  if (!list) return NextResponse.json({ error: "not found" }, { status: 404 });

  const body = (await req.json().catch(() => null)) as Partial<ListActivity> | null;
  const activity: ListActivity = {
    created: body?.created === true,
    added: names(body?.added), edited: names(body?.edited), removed: names(body?.removed),
  };
  const { data: me } = await supabase.from("household_members").select("display_name")
    .eq("household_id", list.household_id).eq("user_id", userId).maybeSingle();
  const msg = listMessage(list, (me?.display_name as string | undefined) ?? "", activity);
  if (!msg) return NextResponse.json({ notified: 0 });

  const notified = await notifyHousehold(createAdminClient(), list.household_id, msg, { kind: "lists", exceptUserId: userId });
  return NextResponse.json({ notified });
}
