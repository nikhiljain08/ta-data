import { useEffect, useState } from "react";
import type { ActivityEntry } from "../main/activity";
import type { QueryReply } from "../main/agent-api";

const OUTCOME: Record<ActivityEntry["outcome"], { text: string; cls: string }> = {
  ok: { text: "OK", cls: "ok" },
  timeout: { text: "Timed out", cls: "bad" },
  unreachable: { text: "Tally not reachable", cls: "bad" },
  "app-error": { text: "Tally error", cls: "bad" },
  empty: { text: "Empty reply", cls: "warn" },
  "too-large": { text: "Reply too large", cls: "bad" },
  blocked: { text: "Blocked (not read-only)", cls: "bad" },
  error: { text: "Error", cls: "bad" },
};

const kb = (n: number): string => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const secs = (ms: number): string => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

/** The last requests the agent sent to Tally: what, how long, and whether Tally answered. Refreshes while the page is visible. */
export function ActivityPanel({ load, pollMs = 3000 }: { load: () => Promise<QueryReply<ActivityEntry[]>>; pollMs?: number }) {
  const [rows, setRows] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    const run = (): void => {
      void load().then((r) => {
        if (!live) return;
        if (r.ok) {
          setRows(r.data);
          setError(undefined);
        } else setError(r.error);
      });
    };
    run();
    if (pollMs <= 0) return () => void (live = false);
    const t = setInterval(() => document.visibilityState !== "hidden" && run(), pollMs);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [load, pollMs]);
  return (
    <section className="activity" aria-label="Activity">
      <h2>Activity</h2>
      <p>The last requests sent to Tally. Only reads. A slow or failed request shows here at once.</p>
      {error !== undefined ? <p role="alert">{error}</p> : null}
      {rows === null ? null : rows.length === 0 ? (
        <p>Nothing sent to Tally yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Request</th>
              <th>Took</th>
              <th>Reply</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.at}-${i}`}>
                <td>{new Date(r.at).toLocaleTimeString("en-IN")}</td>
                <td>
                  {r.id}
                  {r.detail !== "" ? <span className="muted"> ({r.detail})</span> : null}
                </td>
                <td>{secs(r.ms)}</td>
                <td>{kb(r.bytesIn)}</td>
                <td>
                  <span className={`chip ${OUTCOME[r.outcome].cls}`}>{OUTCOME[r.outcome].text}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
