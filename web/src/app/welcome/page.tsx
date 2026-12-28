import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Tour } from "./tour";

/**
 * How Listify works, in four steps with example data (nothing is saved). Shown once to new
 * accounts before setting up a household; replayable from the guide in Settings.
 */
export default async function WelcomePage(props: PageProps<"/welcome">) {
  const { replay } = (await props.searchParams) as { replay?: string };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  let next = "/settings/guide";
  if (!replay) {
    const { count } = await supabase.from("household_members")
      .select("*", { count: "exact", head: true }).eq("user_id", data.claims.sub);
    next = count ? "/" : "/onboarding";
  }
  return <Tour next={next} replay={!!replay} />;
}
