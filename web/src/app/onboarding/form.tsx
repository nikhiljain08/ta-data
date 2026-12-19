"use client";

import { useActionState } from "react";
import { createOrganisation, type OnboardingState } from "@/app/actions/org";

export function OnboardingForm() {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createOrganisation, null);
  return (
    <form action={action} className="space-y-3">
      <label className="text-xs font-medium text-foreground block" htmlFor="org-name">
        Organisation name
      </label>
      <input
        id="org-name"
        name="name"
        maxLength={120}
        required
        className="w-full px-3 py-2.5 rounded-lg border border-border bg-card text-sm outline-none focus:border-primary/60"
      />
      {state?.error && (
        <div className="text-xs text-danger bg-danger/10 border border-danger/20 rounded-lg px-3 py-2">
          {state.error}
        </div>
      )}
      <button
        type="submit"
        disabled={pending}
        className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium cursor-pointer disabled:opacity-60"
      >
        {pending ? "Creating..." : "Create organisation"}
      </button>
    </form>
  );
}
