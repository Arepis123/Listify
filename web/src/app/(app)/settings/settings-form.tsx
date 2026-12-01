"use client";

import { useActionState } from "react";
import { updateSettings } from "../../actions";

export function SettingsForm({ householdName, displayName, keepImages, storedImages }: {
  householdName: string; displayName: string; keepImages: boolean; storedImages: number;
}) {
  const [state, action, pending] = useActionState(updateSettings, undefined);
  // ~250 KB per compressed receipt against Supabase's 1 GB free storage
  const usedMb = Math.round(storedImages * 0.25);

  return (
    <form action={action} className="rounded-box border border-base-300 bg-base-100 space-y-4 p-4">
      <div>
        <label className="block mb-1 text-sm font-medium text-base-content/70" htmlFor="display_name">Your name</label>
        <input id="display_name" name="display_name" defaultValue={displayName} className="input w-full" />
      </div>
      <div>
        <label className="block mb-1 text-sm font-medium text-base-content/70" htmlFor="household_name">Household name</label>
        <input id="household_name" name="household_name" defaultValue={householdName} className="input w-full" />
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="keep_receipt_images" defaultChecked={keepImages} className="toggle toggle-primary mt-0.5 shrink-0" />
        <span className="text-sm">
          <span className="block font-medium">Keep receipt photos</span>
          <span className="text-base-content/60">
            When off, the photo is deleted after you confirm a receipt; items and prices are kept.
            {storedImages > 0 && ` ${storedImages} stored (~${usedMb} MB of 1 GB).`}
          </span>
        </span>
      </label>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={pending}>Save</button>
        {state?.ok && <span className="text-primary text-sm">{state.ok}</span>}
        {state?.error && <span className="text-error text-sm">{state.error}</span>}
      </div>
    </form>
  );
}
