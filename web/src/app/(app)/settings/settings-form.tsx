"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { updateSettings } from "../../actions";

export function SettingsForm({ householdName, displayName, keepImages, storedImages, personal }: {
  householdName: string; displayName: string; keepImages: boolean; storedImages: number;
  /** your private space: it has no shared name to edit */
  personal?: boolean;
}) {
  const [state, action, pending] = useActionState(updateSettings, undefined);
  // ~250 KB per compressed receipt against Supabase's 1 GB free storage
  const usedMb = Math.round(storedImages * 0.25);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{personal ? "Personal space" : "Household"}</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="display_name">Your name</Label>
            <Input id="display_name" name="display_name" defaultValue={displayName} />
          </div>
          {!personal && (
            <div className="space-y-2">
              <Label htmlFor="household_name">Household name</Label>
              <Input id="household_name" name="household_name" defaultValue={householdName} />
            </div>
          )}
          <div className="flex items-start justify-between gap-4">
            <Label htmlFor="keep_receipt_images" className="block font-normal">
              <span className="block font-medium">Keep receipt photos</span>
              <span className="text-muted-foreground mt-1 block text-sm leading-snug">
                When off, the photo is deleted after you confirm a receipt; items and prices are kept.
                {storedImages > 0 && ` ${storedImages} stored (~${usedMb} MB of 1 GB).`}
              </span>
            </Label>
            <Switch id="keep_receipt_images" name="keep_receipt_images" defaultChecked={keepImages} className="mt-0.5" />
          </div>
          <div className="flex items-center gap-3">
            <Button disabled={pending}>Save</Button>
            {state?.ok && <span className="text-muted-foreground text-sm">{state.ok}</span>}
            {state?.error && <span className="text-destructive text-sm">{state.error}</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
