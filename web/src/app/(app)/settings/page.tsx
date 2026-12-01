import { requireHousehold } from "@/lib/household";
import { regenerateInvite, signOut } from "../../actions";
import { SettingsForm } from "./settings-form";
import { CopyButton } from "./copy-button";
import { ThemePicker } from "./theme-picker";
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

export default async function SettingsPage() {
  const { supabase, household, displayName, userId } = await requireHousehold();
  const [{ data: members }, { data: usage }] = await Promise.all([
    supabase.from("household_members").select("user_id, display_name, role").eq("household_id", household.id),
    supabase.from("receipts").select("id", { count: "exact" }).eq("household_id", household.id).not("storage_path", "is", null),
  ]);

  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <main className="space-y-6 px-4 pt-6">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <section className="rounded-box border border-base-300 bg-base-100 p-4">
        <h2 className="mb-3 font-medium">Appearance</h2>
        <ThemePicker initial={theme} />
      </section>

      <SettingsForm
        householdName={household.name}
        displayName={displayName}
        keepImages={household.keep_receipt_images}
        storedImages={usage?.length ?? 0}
      />

      <section className="rounded-box border border-base-300 bg-base-100 p-4">
        <h2 className="mb-1 font-medium">Invite family</h2>
        <p className="text-base-content/60 mb-3 text-sm">Share this code. They sign up, choose “Join with code” and enter it.</p>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-field bg-base-200 px-4 py-3 text-center text-lg font-semibold tracking-[0.3em]">
            {household.invite_code}
          </code>
          <CopyButton text={household.invite_code} />
        </div>
        <form action={regenerateInvite} className="mt-2">
          <button className="btn btn-ghost btn-xs">Generate a new code (old one stops working)</button>
        </form>
      </section>

      <section className="rounded-box border border-base-300 bg-base-100 p-4">
        <h2 className="mb-2 font-medium">Members</h2>
        <ul className="space-y-1 text-sm">
          {(members ?? []).map((m) => (
            <li key={m.user_id} className="flex justify-between">
              <span>{m.display_name || "Unnamed"}{m.user_id === userId ? " (you)" : ""}</span>
              <span className="text-base-content/60 capitalize">{m.role}</span>
            </li>
          ))}
        </ul>
      </section>

      <form action={signOut}>
        <button className="btn w-full">Sign out</button>
      </form>
    </main>
  );
}
