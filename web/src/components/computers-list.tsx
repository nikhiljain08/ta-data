"use client";

import { useState } from "react";
import { isOnline, lastSyncLabel } from "@/lib/v2/clients";

export type AgentRow = { id: string; device_name: string; version: string | null; last_seen_at: string | null };

function RevokeButton({ id, revoke }: { id: string; revoke: (id: string) => Promise<{ error?: string }> }) {
  const [step, setStep] = useState<"idle" | "confirm" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  if (step === "done") return <span className="text-xs text-muted-foreground">Revoked</span>;

  const confirm = async () => {
    setStep("busy");
    const res = await revoke(id);
    if (res.error) {
      setError(res.error);
      setStep("idle");
    } else {
      setStep("done");
    }
  };

  return (
    <span className="inline-flex flex-col items-end gap-1">
      {step === "idle" ? (
        <button
          type="button"
          onClick={() => {
            setError(null);
            setStep("confirm");
          }}
          className="text-xs text-danger hover:underline cursor-pointer"
        >
          Revoke
        </button>
      ) : (
        <span className="inline-flex gap-2 text-xs">
          <button
            type="button"
            disabled={step === "busy"}
            onClick={confirm}
            className="text-danger font-medium cursor-pointer disabled:opacity-60"
          >
            Confirm revoke
          </button>
          <button type="button" disabled={step === "busy"} onClick={() => setStep("idle")} className="cursor-pointer">
            Cancel
          </button>
        </span>
      )}
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}

export function ComputersList({
  agents,
  now,
  canRevoke,
  revoke,
}: {
  agents: AgentRow[];
  now: Date;
  canRevoke: boolean;
  revoke: (id: string) => Promise<{ error?: string }>;
}) {
  if (agents.length === 0) {
    return <p className="text-sm text-muted-foreground">No computers are paired yet.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Computer</th>
            <th className="px-3 py-2 font-medium">Version</th>
            <th className="px-3 py-2 font-medium">Last seen</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {agents.map((a) => (
            <tr key={a.id} className="border-t border-border">
              <td className="px-3 py-2 font-medium">{a.device_name}</td>
              <td className="px-3 py-2">{a.version ?? "Unknown"}</td>
              <td className="px-3 py-2">{lastSyncLabel(a.last_seen_at, now)}</td>
              <td className="px-3 py-2">{isOnline(a.last_seen_at, now) ? "Online" : "Offline"}</td>
              <td className="px-3 py-2 text-right">{canRevoke && <RevokeButton id={a.id} revoke={revoke} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
