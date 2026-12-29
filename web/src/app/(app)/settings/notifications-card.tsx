"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { type PushPrefs, type PushState, getPrefs, pushState, setPrefs } from "@/lib/push-client";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SettingsRow } from "./menu";

const HELP: Partial<Record<PushState, string>> = {
  "needs-install":
    "On iPhone, notifications only work in the Home Screen app. In Safari, tap Share, then Add to Home Screen, and open Listify from there.",
  denied: "Notifications are blocked for Listify. Turn them on in your phone's Settings, under Notifications.",
  unsupported: "This browser can't show notifications.",
};

const SHORT: Partial<Record<PushState, string>> = {
  "needs-install": "Set up",
  denied: "Blocked",
  unsupported: "Not available",
};

const OFF: PushPrefs = { receipts: false, lists: false, reminders: false, budget: false, updates: false };

/** This device's notification state and choices, and changing them. */
function usePush() {
  const [state, setState] = useState<PushState | null>(null);
  const [prefs, setLocal] = useState<PushPrefs>(OFF);
  const [busy, setBusy] = useState<keyof PushPrefs | null>(null);

  useEffect(() => {
    (async () => {
      const s = await pushState();
      setLocal((s === "on" ? await getPrefs() : null) ?? OFF);
      setState(s);
    })();
  }, []);

  async function toggle(kind: keyof PushPrefs, on: boolean) {
    const next = { ...prefs, [kind]: on };
    setBusy(kind);
    try {
      const s = await setPrefs(next);
      setState(s);
      setLocal(s === "on" ? next : OFF);
      if (s === "denied") toast.error("Notifications are blocked. You can allow them in your phone's Settings.");
    } catch (e) {
      toast.error(`Couldn't change notifications: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  }
  return { state, prefs, busy, toggle, ready: state === "on" || state === "off" };
}

/** Settings menu row: what this device gets, opening the page with the switches. */
export function NotificationsRow() {
  const { state, prefs, ready } = usePush();
  const on = [prefs.lists && "Lists", prefs.reminders && "Shopping day", prefs.receipts && "Receipts", prefs.budget && "Spending",
    prefs.updates && "New features"].filter((k) => !!k);
  const value = state === null ? "" : !ready ? SHORT[state]
    : on.length === 5 ? "All" : on.length > 2 ? `${on.length} of 5` : on.length === 1 ? `${on[0]} only` : on.length ? on.join(" & ") : "Off";
  return <SettingsRow href="/settings/notifications" icon={Bell} label="Notifications" value={value} />;
}

function Choice({ id, label, description, checked, busy, onChange }: {
  id: string; label: string; description: string; checked: boolean; busy: boolean; onChange: (on: boolean) => void;
}) {
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-3">
      <Label htmlFor={id} className="block font-normal">
        <span className="block font-medium">
          {label}
          {/* the first time, the phone registers with Apple / Google: can take a few seconds */}
          {busy && <span className="text-muted-foreground font-normal">{checked ? " · Turning off…" : " · Turning on…"}</span>}
        </span>
        <span className="text-muted-foreground mt-0.5 block text-sm leading-snug">{description}</span>
      </Label>
      <Switch id={id} checked={checked} disabled={busy} onCheckedChange={onChange} className="mt-0.5" />
    </li>
  );
}

/** Settings → Notifications: the kinds, per device; or how to make it work here. */
export function NotificationsDetail() {
  const { state, prefs, busy, toggle, ready } = usePush();
  if (state === null) return <div className="bg-card h-32 animate-pulse rounded-xl border" />;
  if (!ready) return <p className="bg-card rounded-xl border p-4 text-sm">{HELP[state]}</p>;
  return (
    <ul className="bg-card divide-y overflow-hidden rounded-xl border">
      <Choice id="notify-lists" label="Household lists" checked={prefs.lists} busy={busy === "lists"}
        description="When someone in your household creates a list, or adds or changes items."
        onChange={(on) => toggle("lists", on)} />
      <Choice id="notify-reminders" label="Shopping day" checked={prefs.reminders} busy={busy === "reminders"}
        description="In the morning, when there's a list for that day."
        onChange={(on) => toggle("reminders", on)} />
      <Choice id="notify-receipts" label="Receipts" checked={prefs.receipts} busy={busy === "receipts"}
        description="When a receipt is ready to review, or couldn't be read."
        onChange={(on) => toggle("receipts", on)} />
      <Choice id="notify-budget" label="Spending & budget" checked={prefs.budget} busy={busy === "budget"}
        description="When 80% of the month's budget is used, when it's used up, and on the 1st, what last month came to."
        onChange={(on) => toggle("budget", on)} />
      <Choice id="notify-updates" label="New features" checked={prefs.updates} busy={busy === "updates"}
        description="When something new is added to Listify."
        onChange={(on) => toggle("updates", on)} />
    </ul>
  );
}
