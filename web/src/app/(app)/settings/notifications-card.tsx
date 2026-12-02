"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { type PushState, disablePush, enablePush, pushState } from "@/lib/push-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const HELP: Partial<Record<PushState, string>> = {
  "needs-install":
    "On iPhone, notifications only work in the Home Screen app. In Safari, tap Share, then Add to Home Screen, and open Listify from there.",
  denied: "Notifications are blocked for Listify. Turn them on in your phone's Settings, under Notifications.",
  unsupported: "This browser can't show notifications.",
};

/** Per device: each phone that should be notified turns it on for itself. */
export function NotificationsCard() {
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

  const ready = state === "on" || state === "off";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>
          A receipt takes a few minutes to read. Get notified on this device when it&apos;s ready to review, or if it
          couldn&apos;t be read. Covers everyone&apos;s receipts in this household.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {state === null ? (
          <div className="bg-muted h-6 w-40 animate-pulse rounded" />
        ) : ready ? (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="push" className="font-normal">
              Receipt ready
              {/* the first time, the phone registers with Apple / Google: can take a few seconds */}
              {busy && <span className="text-muted-foreground">{state === "on" ? " · Turning off…" : " · Turning on…"}</span>}
            </Label>
            <Switch id="push" checked={state === "on"} disabled={busy} onCheckedChange={toggle} />
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{HELP[state]}</p>
        )}
      </CardContent>
    </Card>
  );
}
