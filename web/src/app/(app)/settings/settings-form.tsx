"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { type FormState, updateDisplayName, updateHousehold } from "../../actions";

function Saved({ state }: { state: FormState }) {
  if (state?.ok) return <span role="status" className="text-muted-foreground text-sm">{state.ok}</span>;
  if (state?.error) return <span role="alert" className="text-destructive text-sm">{state.error}</span>;
  return null;
}

/** Settings → Household: name (shared households only) and keeping receipt photos. */
export function HouseholdForm({ householdName, keepImages, storedImages, personal, freeGb = 1 }: {
  householdName: string; keepImages: boolean; storedImages: number;
  /** free photo storage: 10 GB on Cloudflare R2, 1 GB on Supabase */
  freeGb?: number;
  /** a personal space has no shared name to edit */
  personal?: boolean;
}) {
  const [state, action, pending] = useActionState(updateHousehold, undefined);
  // ~250 KB per compressed receipt against the free photo storage
  const usedMb = Math.round(storedImages * 0.25);
  return (
    <form action={action} className="bg-card space-y-5 rounded-xl border p-4">
      {!personal && (
        <div className="space-y-2">
          <Label htmlFor="household_name">Household name</Label>
          <Input id="household_name" name="household_name" defaultValue={householdName} maxLength={80} />
        </div>
      )}
      <div className="flex items-start justify-between gap-4">
        <Label htmlFor="keep_receipt_images" className="block font-normal">
          <span className="block font-medium">Keep receipt photos</span>
          <span className="text-muted-foreground mt-1 block text-sm leading-snug">
            When off, the photo is deleted after you confirm a receipt; items and prices are kept.
            {storedImages > 0 && ` ${storedImages} stored (~${usedMb} MB of ${freeGb} GB).`}
          </span>
        </Label>
        <Switch id="keep_receipt_images" name="keep_receipt_images" defaultChecked={keepImages} className="mt-0.5" />
      </div>
      <div className="flex items-center gap-3">
        <Button disabled={pending}>Save</Button>
        <Saved state={state} />
      </div>
    </form>
  );
}

/** Settings → Account: the name others see in this household. */
export function NameForm({ displayName, householdName, personal }: {
  displayName: string; householdName: string; personal?: boolean;
}) {
  const [state, action, pending] = useActionState(updateDisplayName, undefined);
  return (
    <form action={action} className="bg-card space-y-3 rounded-xl border p-4">
      <div className="space-y-2">
        <Label htmlFor="display_name">Your name</Label>
        <Input id="display_name" name="display_name" defaultValue={displayName} maxLength={60} required autoComplete="name" />
        <p className="text-muted-foreground text-xs">
          {personal ? "Shown in your personal space." : `What others in ${householdName} see on ticked items and receipts.`}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Button disabled={pending}>Save</Button>
        <Saved state={state} />
      </div>
    </form>
  );
}
