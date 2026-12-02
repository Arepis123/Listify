import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Household } from "@/lib/types";

/** Which of the user's households this device is showing (per browser, like the theme). */
export const HOUSEHOLD_COOKIE = "household";

/** Remember the active household on this device. Call from a server action. */
export async function setActiveHousehold(id: string) {
  (await cookies()).set(HOUSEHOLD_COOKIE, id, {
    path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true,
  });
}

/**
 * Current user + their active household. A user can belong to several households;
 * the cookie picks one, falling back to the first they joined.
 * Redirects to /login or /onboarding when missing.
 */
export const requireHousehold = cache(async () => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: rows } = await supabase
    .from("household_members")
    .select("display_name, role, households(id, name, invite_code, keep_receipt_images, personal_of)")
    .eq("user_id", userId)
    .order("joined_at", { ascending: true });

  const memberships = (rows ?? [])
    .map((m) => ({
      displayName: m.display_name as string,
      role: m.role as "owner" | "member",
      household: m.households as unknown as Household | null,
    }))
    .filter((m): m is typeof m & { household: Household } => m.household != null);
  if (memberships.length === 0) redirect("/onboarding");

  // a stale cookie (household left/deleted) silently falls back to the first one
  const wanted = (await cookies()).get(HOUSEHOLD_COOKIE)?.value;
  const active = memberships.find((m) => m.household.id === wanted) ?? memberships[0];

  return {
    supabase,
    userId,
    displayName: active.displayName,
    role: active.role,
    household: active.household,
    /** true in the user's own private space (only they can see it) */
    personal: active.household.personal_of != null,
    /** every household this user belongs to, oldest first; their personal space last */
    households: memberships
      .map((m) => ({ id: m.household.id, name: m.household.name, personal: m.household.personal_of != null }))
      .sort((a, b) => Number(a.personal) - Number(b.personal)),
  };
});
