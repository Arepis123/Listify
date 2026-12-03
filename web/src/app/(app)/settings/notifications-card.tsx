"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { type PushState, disablePush, enablePush, pushState } from "@/lib/push-client";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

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

/** This device's notification state, and turning it on / off. */
function usePush() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setState); }, []);

  async function toggle(on: boolean) {
    setBusy(true);
    try {
      if (on) {
        const next = await enablePush();
        setState(next);
        if (next === "on") toast.success("Notifications on for this device");
        if (next === "denied") toast.error("Notifications are blocked. You can allow them in your phone's Settings.");
      } else {
        await disablePush();
        setState("off");
      }
    } catch (e) {
      toast.error(`Couldn't turn on notifications: ${e instanceof Error ? e.message : String(e)}`);
      setState(await pushState());
    } finally {
      setBusy(false);
    }
  }
  return { state, busy, toggle, ready: state === "on" || state === "off" };
}

/**
 * Settings menu row. Where notifications can work, the switch is right in the row; otherwise the
 * row says why ("Set up", "Blocked") and opens the page that explains what to do.
 */
export function NotificationsRow() {
  const { state, busy, toggle, ready } = usePush();
  const icon = <Bell className="text-muted-foreground size-5 shrink-0" />;
  if (state !== null && !ready) {
    return (
      <li>
        <Link href="/settings/notifications" className="active:bg-muted flex min-h-12 items-center gap-3 px-4 py-3">
          {icon}
          <span className="min-w-0 flex-1 truncate font-medium">Receipt notifications</span>
          <span className="text-muted-foreground text-sm">{SHORT[state]}</span>
          <ChevronRight className="text-muted-foreground -mr-1 size-4 shrink-0" />
        </Link>
      </li>
    );
  }
  return (
    <li className="flex min-h-12 items-center gap-3 px-4 py-3">
      {icon}
      <Label htmlFor="push" className="min-w-0 flex-1 truncate text-base font-medium">
        Receipt notifications
        {busy && <span className="text-muted-foreground text-sm font-normal">{state === "on" ? " · Turning off…" : " · Turning on…"}</span>}
      </Label>
      {/* the first time, the phone registers with Apple / Google: can take a few seconds */}
      <Switch id="push" checked={state === "on"} disabled={busy || state === null} onCheckedChange={toggle} />
    </li>
  );
}

/** Settings → Notifications: what it does and, if needed, how to make it work on this device. */
export function NotificationsDetail() {
  const { state, busy, toggle, ready } = usePush();
  return (
    <div className="bg-card space-y-3 rounded-xl border p-4">
      {state === null ? (
        <div className="bg-muted h-6 w-40 animate-pulse rounded" />
      ) : ready ? (
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="push" className="font-normal">
            Receipt notifications
            {busy && <span className="text-muted-foreground">{state === "on" ? " · Turning off…" : " · Turning on…"}</span>}
          </Label>
          <Switch id="push" checked={state === "on"} disabled={busy} onCheckedChange={toggle} />
        </div>
      ) : (
        <p className="text-sm">{HELP[state]}</p>
      )}
    </div>
  );
}
