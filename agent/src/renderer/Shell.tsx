import type { ReactNode } from "react";

const STEPS = ["Connect", "Find Tally", "Choose companies"];

/** `step` is the 1-based step now in progress; earlier steps show as done. */
export function Shell({ step, children }: { step: number; children: ReactNode }) {
  return (
    <div className="setup">
      <aside className="side">
        <div className="brand">TallySync</div>
        <ol className="steps" aria-label="Setup progress">
          {STEPS.map((s, i) => (
            <li key={s} className={i + 1 < step ? "done" : i + 1 === step ? "now" : ""} aria-current={i + 1 === step ? "step" : undefined}>
              <span className="num">{i + 1 < step ? "\u2713" : i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <p className="note">Reads from Tally. Changes nothing in your books.</p>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
