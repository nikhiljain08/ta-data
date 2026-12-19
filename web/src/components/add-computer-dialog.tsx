"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Download, X } from "lucide-react";
import { formatCode, type PairResult } from "@/lib/v2/pairing";
import { browserListAgentIds, browserRequestCode } from "@/lib/v2/browser-deps";

type Phase =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "code"; code: string; expiresAt: number }
  | { kind: "expired" }
  | { kind: "paired" }
  | { kind: "error"; message: string };

export type AddComputerProps = {
  orgId: string;
  orgName: string;
  canCreate: boolean;
  installerUrl?: string;
  // Default to the browser implementations; tests pass fakes.
  requestCode?: (orgId: string) => Promise<PairResult>;
  listAgentIds?: (orgId: string) => Promise<string[]>;
  // Injected so tests control time.
  now?: () => number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (h: unknown) => void;
};

function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function AddComputerDialog(props: AddComputerProps) {
  const { orgId, orgName, canCreate, installerUrl } = props;
  const requestCode = props.requestCode ?? browserRequestCode;
  const listAgentIds = props.listAgentIds ?? browserListAgentIds;
  const now = props.now ?? Date.now;
  const setTimer = props.setInterval ?? ((fn, ms) => window.setInterval(fn, ms));
  const clearTimer = props.clearInterval ?? ((h) => window.clearInterval(h as number));

  const [phase, setPhase] = useState<Phase>({ kind: "closed" });
  const [remaining, setRemaining] = useState(0);
  const [copied, setCopied] = useState(false);
  // Set synchronously so a double-click cannot start a second request before state updates.
  const inFlight = useRef(false);
  const baseline = useRef<Set<string> | null>(null);
  // Bumped on close so a request that finishes after close cannot reopen the panel.
  const epoch = useRef(0);

  const issue = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const mine = epoch.current;
    setCopied(false);
    setPhase({ kind: "loading" });
    try {
      try {
        baseline.current = new Set(await listAgentIds(orgId));
      } catch {
        baseline.current = null; // the first poll sets it
      }
      const res = await requestCode(orgId);
      if (mine !== epoch.current) return;
      if (!res.ok) {
        setPhase({
          kind: "error",
          message:
            res.reason === "forbidden"
              ? "Only an owner or accountant can add a computer"
              : "Could not get a code. Try again.",
        });
        return;
      }
      setRemaining(res.expiresAt - now());
      setPhase({ kind: "code", code: res.code, expiresAt: res.expiresAt });
    } finally {
      inFlight.current = false;
    }
  }, [orgId, requestCode, listAgentIds, now]);

  const open = () => {
    if (inFlight.current || phase.kind !== "closed") return;
    void issue();
  };

  const close = () => {
    epoch.current += 1;
    baseline.current = null;
    setPhase({ kind: "closed" });
  };

  const expiresAt = phase.kind === "code" ? phase.expiresAt : null;

  useEffect(() => {
    if (expiresAt === null) return;
    const tick = setTimer(() => {
      const left = expiresAt - now();
      if (left <= 0) {
        setPhase({ kind: "expired" });
        return;
      }
      setRemaining(left);
    }, 1000);
    const poll = setTimer(async () => {
      try {
        const ids = await listAgentIds(orgId);
        if (baseline.current === null) {
          baseline.current = new Set(ids);
        } else if (ids.some((id) => !baseline.current!.has(id))) {
          setPhase((p) => (p.kind === "code" ? { kind: "paired" } : p));
        }
      } catch {
        // keep waiting; the next poll tries again
      }
    }, 5000);
    return () => {
      clearTimer(tick);
      clearTimer(poll);
    };
    // The timer helpers are stable per render of the caller; only the code's expiry restarts them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAt, orgId]);

  const copy = async () => {
    if (phase.kind !== "code") return;
    try {
      await navigator.clipboard.writeText(formatCode(phase.code));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      {canCreate && (
        <button
          type="button"
          onClick={open}
          className="px-2.5 py-1 rounded-md bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
        >
          Add computer
        </button>
      )}
      {phase.kind !== "closed" && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30">
          <aside
            role="dialog"
            aria-label={`Add computer for ${orgName}`}
            className="w-full max-w-sm h-full bg-card border-l border-border p-5 overflow-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-foreground">Add a computer</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{orgName}</p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {phase.kind === "loading" && <p className="text-sm text-muted-foreground">Getting a code...</p>}

              {phase.kind === "code" && (
                <>
                  <div className="rounded-lg border border-border bg-background px-4 py-5 text-center">
                    <div className="font-mono text-3xl tracking-widest text-foreground">{formatCode(phase.code)}</div>
                    <p className="text-xs text-muted-foreground mt-2">Expires in {mmss(remaining)}. Works once.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={copy}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border text-xs cursor-pointer"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "Copied" : "Copy code"}
                    </button>
                    {installerUrl && (
                      <a
                        href={installerUrl}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border text-xs"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download installer
                      </a>
                    )}
                  </div>
                  <ol className="text-xs text-muted-foreground list-decimal pl-4 space-y-1">
                    <li>
                      <a href={`/o/${orgId}/settings/downloads`} className="text-primary hover:underline">
                        Download the agent
                      </a>{" "}
                      and install it on the computer that runs Tally.
                    </li>
                    <li>Enter this code when the agent asks for it.</li>
                  </ol>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                    Waiting for the computer
                  </span>
                </>
              )}

              {phase.kind === "paired" && (
                <p className="rounded-lg bg-primary/10 text-primary px-3 py-2 text-sm">Computer paired</p>
              )}

              {phase.kind === "expired" && (
                <>
                  <p className="text-sm text-foreground">This code has expired.</p>
                  <button
                    type="button"
                    onClick={() => void issue()}
                    className="px-2.5 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                  >
                    Get a new code
                  </button>
                </>
              )}

              {phase.kind === "error" && (
                <>
                  <p className="text-sm text-danger">{phase.message}</p>
                  {phase.message !== "Only an owner or accountant can add a computer" && (
                    <button
                      type="button"
                      onClick={() => void issue()}
                      className="px-2.5 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                    >
                      Get a new code
                    </button>
                  )}
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
