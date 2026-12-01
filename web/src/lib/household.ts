import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Household } from "@/lib/types";

/** Current user + their household. Redirects to /login or /onboarding when missing. */
export const requireHousehold = cache(async () => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: membership } = await supabase
    .from("household_members")
    .select("display_name, role, households(id, name, invite_code, keep_receipt_images)")
    .eq("user_id", userId)
    .order("joined_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const household = membership?.households as unknown as Household | null;
  if (!membership || !household) redirect("/onboarding");

  return {
    supabase,
    userId,
    displayName: membership.display_name as string,
    role: membership.role as "owner" | "member",
    household,
  };
});
