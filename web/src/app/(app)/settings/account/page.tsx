import Link from "next/link";
import { ChevronRight, KeyRound, Mail } from "lucide-react";
import { requireHousehold } from "@/lib/household";
import { NameForm } from "../settings-form";
import { SignOutButton } from "../sign-out-button";
import { Subpage, SubpageHeader } from "../menu";

export default async function AccountPage() {
  const { supabase, household, displayName, personal } = await requireHousehold();
  const { data: claims } = await supabase.auth.getClaims();
  const email = (claims?.claims?.email as string | undefined) ?? "";
  return (
    <Subpage>
      <SubpageHeader title="Account" />
      <NameForm displayName={displayName} householdName={household.name} personal={personal} />
      <ul className="bg-card divide-y overflow-hidden rounded-xl border">
        <li className="flex min-h-12 items-center gap-3 px-4 py-3">
          <Mail className="text-muted-foreground size-5 shrink-0" />
          <span className="font-medium">Email</span>
          <span className="text-muted-foreground min-w-0 flex-1 truncate text-right text-sm">{email}</span>
        </li>
        <li>
          <Link href="/reset-password" className="active:bg-muted flex min-h-12 items-center gap-3 px-4 py-3">
            <KeyRound className="text-muted-foreground size-5 shrink-0" />
            <span className="flex-1 font-medium">Change password</span>
            <ChevronRight className="text-muted-foreground -mr-1 size-4 shrink-0" />
          </Link>
        </li>
      </ul>
      <SignOutButton />
    </Subpage>
  );
}
