import { requireHousehold } from "@/lib/household";
import { regenerateInvite } from "../../actions";
import { SignOutButton } from "./sign-out-button";
import { SettingsForm } from "./settings-form";
import { CopyButton } from "./copy-button";
import { HouseholdsCard } from "./households-card";
import { MembersCard } from "./members-card";
import { ThemePicker } from "@/components/theme-picker";
import { ListSizePicker } from "./list-size-picker";
import { NotificationsCard } from "./notifications-card";
import { LIST_SIZE_COOKIE, parseListSize } from "@/lib/list-size";
import { Button, buttonVariants } from "@/components/ui/button";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CategoriesEditor } from "./categories-editor";
import type { Category } from "@/lib/types";
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

export default async function SettingsPage() {
  const { supabase, household, households, displayName, userId, personal } = await requireHousehold();
  const [{ data: members }, { data: usage }, { data: categories }] = await Promise.all([
    supabase.from("household_members").select("user_id, display_name, role, joined_at").eq("household_id", household.id),
    supabase.from("receipts").select("id", { count: "exact" }).eq("household_id", household.id).not("storage_path", "is", null),
    supabase.from("categories").select("*").eq("household_id", household.id).order("position").order("created_at"),
  ]);

  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const listSize = parseListSize(jar.get(LIST_SIZE_COOKIE)?.value);

  return (
    <main className="space-y-4 px-4 pt-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
        </CardHeader>
        <CardContent>
          <ThemePicker initial={theme} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>List size</CardTitle>
          <CardDescription>Text size and spacing of list items, when planning and shopping. Saved on this device.</CardDescription>
        </CardHeader>
        <CardContent>
          <ListSizePicker initial={listSize} />
        </CardContent>
      </Card>

      <NotificationsCard />

      <CategoriesEditor householdId={household.id} initial={(categories ?? []) as Category[]} />

      <SettingsForm
        householdName={household.name}
        displayName={displayName}
        keepImages={household.keep_receipt_images}
        storedImages={usage?.length ?? 0}
        personal={personal}
      />

      {/* nobody can join a personal space, so no invite code or members there */}
      {!personal && (
        <Card>
          <CardHeader>
            <CardTitle>Invite family</CardTitle>
            <CardDescription>Share this code. New to Listify: sign up and choose “Join with code”. Already using it: Settings → Join another household.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <code className="flex h-11 flex-1 items-center justify-center rounded-lg bg-muted font-mono text-lg font-semibold tracking-[0.3em]">
                {household.invite_code}
              </code>
              <CopyButton text={household.invite_code} />
            </div>
            <form action={regenerateInvite} className="mt-1">
              <Button variant="link" size="sm" className="text-muted-foreground px-0 font-normal">
                Generate a new code (old one stops working)
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <HouseholdsCard households={households} activeId={household.id} />

      {!personal && (
        <MembersCard householdId={household.id} householdName={household.name} userId={userId}
          members={(members ?? []) as { user_id: string; display_name: string; role: "owner" | "member"; joined_at: string }[]} />
      )}

      <Link href="/reset-password" className={cn(buttonVariants({ variant: "outline" }), "w-full")}>
        <KeyRound /> Change password
      </Link>

      <SignOutButton />
    </main>
  );
}
