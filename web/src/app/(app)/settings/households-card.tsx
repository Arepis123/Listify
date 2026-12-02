"use client";

import { useActionState, useTransition } from "react";
import { Check, ChevronRight, Home, Loader2, Lock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { joinAnotherHousehold, openPersonalSpace, switchHousehold } from "../../actions";

export function HouseholdsCard({ households, activeId }: {
  households: { id: string; name: string; personal: boolean }[];
  activeId: string;
}) {
  const [state, joinAction, joining] = useActionState(joinAnotherHousehold, undefined);
  const [switching, startSwitch] = useTransition();
  const hasPersonal = households.some((h) => h.personal);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Households</CardTitle>
        <CardDescription>
          {households.length > 1
            ? "Tap one to show its lists on this device. Your personal space is only visible to you."
            : "Shopping for another home too? Join it with its invite code. Or keep your own lists in a personal space."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="divide-y overflow-hidden rounded-lg border">
            {households.map((h) => {
              const active = h.id === activeId;
              return (
                <li key={h.id}>
                  <button type="button" disabled={active || switching}
                    onClick={() => startSwitch(() => switchHousehold(h.id))}
                    aria-current={active ? "true" : undefined}
                    className="flex w-full items-center gap-3 px-3 py-3 text-left text-sm transition-colors active:bg-muted disabled:cursor-default">
                    {h.personal
                      ? <Lock className="text-muted-foreground size-4 shrink-0" />
                      : <Home className="text-muted-foreground size-4 shrink-0" />}
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {h.personal ? <>Personal <span className="text-muted-foreground font-normal">· only you</span></> : h.name}
                    </span>
                    {active
                      ? <span className="text-muted-foreground flex items-center gap-1 text-xs"><Check className="size-4" /> Active</span>
                      : <ChevronRight className="text-muted-foreground size-4" />}
                  </button>
                </li>
              );
            })}
            {!hasPersonal && (
              <li>
                <button type="button" disabled={switching} onClick={() => startSwitch(() => openPersonalSpace())}
                  className="flex w-full items-center gap-3 px-3 py-3 text-left text-sm transition-colors active:bg-muted">
                  <Plus className="text-muted-foreground size-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Personal space</span>
                    <span className="text-muted-foreground block text-xs">Your own lists and spending, only you can see them</span>
                  </span>
                  {switching ? <Loader2 className="text-muted-foreground size-4 animate-spin" /> : <ChevronRight className="text-muted-foreground size-4" />}
                </button>
              </li>
            )}
          </ul>

        <form action={joinAction} className="space-y-2">
          <Label htmlFor="join_code">Join another household</Label>
          <div className="flex gap-2">
            <Input id="join_code" name="code" required placeholder="Invite code" autoComplete="off"
              autoCapitalize="characters" className="uppercase tracking-widest placeholder:normal-case placeholder:tracking-normal" />
            <Button className="shrink-0" disabled={joining}>
              {joining && <Loader2 className="animate-spin" />} Join
            </Button>
          </div>
          {state?.error
            ? <p className="text-destructive text-sm">{state.error}</p>
            : <p className="text-muted-foreground text-xs">Your current household and its lists stay as they are.</p>}
        </form>
      </CardContent>
    </Card>
  );
}
