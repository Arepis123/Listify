import { redirect } from "next/navigation";
import { requireHousehold } from "@/lib/household";
import { regenerateInvite } from "../../../actions";
import { Button } from "@/components/ui/button";
import { CopyButton } from "../copy-button";
import { MembersCard } from "../members-card";
import { Subpage, SubpageHeader } from "../menu";

export default async function MembersPage() {
  const { supabase, household, userId, personal } = await requireHousehold();
  if (personal) redirect("/settings"); // nobody can join a personal space
  const { data: members } = await supabase.from("household_members")
    .select("user_id, display_name, role, joined_at").eq("household_id", household.id);
  return (
    <Subpage>
      <SubpageHeader title="Members & invite" description={household.name} />
      <section className="bg-card space-y-2 rounded-xl border p-4">
        <h2 className="font-medium">Invite family</h2>
        <p className="text-muted-foreground text-sm">
          Share this code. New to Listify: sign up and choose “Join with code”. Already using it: Settings → Switch or join.
        </p>
        <div className="flex items-center gap-2 pt-1">
          <code className="bg-muted flex h-11 flex-1 items-center justify-center rounded-lg font-mono text-lg font-semibold tracking-[0.3em]">
            {household.invite_code}
          </code>
          <CopyButton text={household.invite_code} />
        </div>
        <form action={regenerateInvite}>
          <Button variant="link" size="sm" className="text-muted-foreground px-0 font-normal">
            Generate a new code (old one stops working)
          </Button>
        </form>
      </section>
      <MembersCard householdId={household.id} householdName={household.name} userId={userId}
        members={(members ?? []) as { user_id: string; display_name: string; role: "owner" | "member"; joined_at: string }[]} />
    </Subpage>
  );
}
