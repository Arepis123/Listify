import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowLeftRight, ChevronRight, CircleHelp, FileSpreadsheet, Home, Lock, Moon, Tags, Users } from "lucide-react";
import { requireHousehold } from "@/lib/household";
import { LIST_SIZE_COOKIE, parseListSize } from "@/lib/list-size";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { SettingsGroup, SettingsRow } from "./menu";
import { NotificationsRow } from "./notifications-card";

const THEME_LABEL = { system: "System", light: "Light", dark: "Dark" } as const;
const SIZE_LABEL = { compact: "Compact", default: "Default", large: "Large" } as const;

/**
 * Settings as a short grouped menu: you, the household being shown, and this device. Each row
 * shows its current value and opens a small page of its own.
 */
export default async function SettingsPage() {
  const { supabase, household, households, displayName, personal } = await requireHousehold();
  const [{ data: claims }, { count: members }, { count: categories }, { count: storeOrders }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("household_members").select("*", { count: "exact", head: true }).eq("household_id", household.id),
    supabase.from("categories").select("*", { count: "exact", head: true }).eq("household_id", household.id),
    supabase.from("store_layouts").select("*", { count: "exact", head: true }).eq("household_id", household.id),
  ]);
  const email = (claims?.claims?.email as string | undefined) ?? "";
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const size = parseListSize(jar.get(LIST_SIZE_COOKIE)?.value);
  const initials = (displayName || email).trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  const others = households.length - 1;

  return (
    <main className="space-y-6 px-4 pt-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      {/* you: name, email, password, sign out */}
      <Link href="/settings/account" className="bg-card active:bg-muted flex items-center gap-3 rounded-xl border px-4 py-3">
        <span aria-hidden className="bg-primary text-primary-foreground flex size-11 shrink-0 items-center justify-center rounded-full text-base font-semibold">
          {initials}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{displayName || "Your account"}</span>
          <span className="text-muted-foreground block truncate text-sm">{email}</span>
        </span>
        <ChevronRight className="text-muted-foreground -mr-1 size-4 shrink-0" />
      </Link>

      <SettingsGroup title={personal ? "Personal space · only you" : `Household · ${household.name}`}>
        {personal ? (
          <SettingsRow href="/settings/household" icon={Lock} label="Personal space" value="Receipt photos" />
        ) : (
          <>
            <SettingsRow href="/settings/household" icon={Home} label="Household" value={household.name} />
            <SettingsRow href="/settings/members" icon={Users} label="Members & invite"
              value={`${members ?? 1} ${members === 1 ? "person" : "people"}`} />
          </>
        )}
        <SettingsRow href="/settings/households" icon={ArrowLeftRight} label="Switch or join"
          value={others === 0 ? "Just this one" : `${others} other${others === 1 ? "" : "s"}`} />
        <SettingsRow href="/settings/categories" icon={Tags} label="Categories"
          value={storeOrders ? `${categories ?? 0} · ${storeOrders} store order${storeOrders === 1 ? "" : "s"}` : categories ?? 0} />
        <SettingsRow href="/settings/export" icon={FileSpreadsheet} label="Export" value="Spreadsheet" />
      </SettingsGroup>

      <SettingsGroup title="This device">
        <SettingsRow href="/settings/display" icon={Moon} label="Display" value={`${THEME_LABEL[theme]} · ${SIZE_LABEL[size]}`} />
        <NotificationsRow />
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow href="/welcome?replay=1" icon={CircleHelp} label="How Listify works" />
      </SettingsGroup>
    </main>
  );
}
