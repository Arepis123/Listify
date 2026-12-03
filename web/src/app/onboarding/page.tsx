import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OnboardingForms } from "./forms";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  const { count } = await supabase
    .from("household_members")
    .select("*", { count: "exact", head: true })
    .eq("user_id", data.claims.sub);
  if (count) redirect("/");
  // first time here: the short tour of how Listify works comes first (read from the account
  // itself, not the sign-in token, so finishing the tour counts straight away)
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.user_metadata?.tour_seen) redirect("/welcome");

  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Set up your household</h1>
      <p className="text-muted-foreground mt-1 mb-6 text-sm">
        Everyone in a household shares the same lists, receipts and price history.
      </p>
      <OnboardingForms />
    </main>
  );
}
