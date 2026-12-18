import { Shell } from "./Shell";
import type { ViewModel } from "./types";

const STEPS = [
  "Open TallyPrime and open your company.",
  "Press F1 (Help), then choose Settings.",
  "Choose Connectivity.",
  "Set a port (use 9000).",
  "Turn the connection on.",
];

export function TallyOff({ onRetry }: { vm: ViewModel; onRetry: () => void }) {
  return (
    <Shell step={2}>
      <span className="chip warn">Tally not reachable</span>
      <h1>Turn on Tally&#8217;s connection</h1>
      <p>TallySync looked for Tally on port 9000 and got no answer. Tally has to allow connections from this computer. Menu names can differ slightly by version.</p>
      <ol className="howto" aria-label="Steps">
        {STEPS.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <div className="actions">
        <button type="button" className="primary" onClick={onRetry}>
          Check again
        </button>
      </div>
    </Shell>
  );
}
