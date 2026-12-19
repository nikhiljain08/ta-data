"use client";

import { useState } from "react";

type Member = { user_id: string; role: string };

function RemoveButton({
  orgId,
  userId,
  remove,
}: {
  orgId: string;
  userId: string;
  remove: (orgId: string, userId: string) => Promise<{ error?: string }>;
}) {
  const [step, setStep] = useState<"idle" | "confirm" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  if (step === "done") return <span className="text-xs text-muted-foreground">Removed</span>;
  if (step === "idle") {
    return (
      <button type="button" onClick={() => setStep("confirm")} className="text-xs text-danger hover:underline cursor-pointer">
        Remove
      </button>
    );
  }
  return (
    <span className="inline-flex flex-col items-end gap-1 text-xs">
      <span className="inline-flex gap-2">
        <button
          type="button"
          className="text-danger font-medium cursor-pointer"
          onClick={async () => {
            const res = await remove(orgId, userId);
            if (res.error) {
              setError(res.error);
              setStep("idle");
            } else setStep("done");
          }}
        >
          Confirm remove
        </button>
        <button type="button" className="cursor-pointer" onClick={() => setStep("idle")}>
          Cancel
        </button>
      </span>
      {error && <span className="text-danger">{error}</span>}
    </span>
  );
}

export function MembersList({
  orgId,
  members,
  currentUserId,
  canRemove,
  remove,
}: {
  orgId: string;
  members: Member[];
  currentUserId: string;
  canRemove: boolean;
  remove: (orgId: string, userId: string) => Promise<{ error?: string }>;
}) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {members.map((m) => (
        <li key={m.user_id} className="flex items-center justify-between px-3 py-2 text-sm">
          <span>
            <span className="font-mono text-xs text-muted-foreground">{m.user_id.slice(0, 8)}</span>
            {m.user_id === currentUserId && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
            <span className="ml-3 capitalize">{m.role}</span>
          </span>
          {canRemove && m.user_id !== currentUserId && <RemoveButton orgId={orgId} userId={m.user_id} remove={remove} />}
        </li>
      ))}
    </ul>
  );
}
