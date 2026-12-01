"use client";

import { useActionState, useState } from "react";
import { createHousehold, joinHousehold } from "../actions";

export function OnboardingForms() {
  const [tab, setTab] = useState<"create" | "join">("create");
  const [createState, createAction, creating] = useActionState(createHousehold, undefined);
  const [joinState, joinAction, joining] = useActionState(joinHousehold, undefined);

  return (
    <div className="rounded-box border border-base-300 bg-base-100 p-5">
      <div role="tablist" className="tabs tabs-box mb-5 grid grid-cols-2">
        {(["create", "join"] as const).map((t) => (
          <button key={t} type="button" role="tab" onClick={() => setTab(t)}
            className={`tab ${tab === t ? "tab-active" : ""}`}>
            {t === "create" ? "Create new" : "Join with code"}
          </button>
        ))}
      </div>

      {tab === "create" ? (
        <form action={createAction} className="space-y-4">
          <Field name="display_name" label="Your name" placeholder="e.g. Aisyah" />
          <Field name="name" label="Household name" placeholder="e.g. Rumah Kami" />
          {createState?.error && <p className="text-error text-sm">{createState.error}</p>}
          <button className="btn btn-primary w-full" disabled={creating}>Create household</button>
        </form>
      ) : (
        <form action={joinAction} className="space-y-4">
          <Field name="display_name" label="Your name" placeholder="e.g. Aisyah" />
          <Field name="code" label="Invite code" placeholder="8 characters" upper />
          {joinState?.error && <p className="text-error text-sm">{joinState.error}</p>}
          <button className="btn btn-primary w-full" disabled={joining}>Join household</button>
        </form>
      )}
    </div>
  );
}

function Field({ name, label, placeholder, upper }: { name: string; label: string; placeholder: string; upper?: boolean }) {
  return (
    <div>
      <label className="block mb-1 text-sm font-medium text-base-content/70" htmlFor={name}>{label}</label>
      <input id={name} name={name} required placeholder={placeholder}
        className={`input w-full ${upper ? "uppercase tracking-widest" : ""}`} />
    </div>
  );
}
