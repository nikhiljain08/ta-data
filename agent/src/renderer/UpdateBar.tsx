import type { UpdatePayload } from "../main/agent-api";
import type { UpdateState } from "../main/updater";

interface Props {
  update: UpdatePayload | null;
  onCheck: () => void;
  onInstall: () => void;
  /** Manual mode: opens the download page. The window passes no URL. */
  onDownload?: () => void;
  onApplyComponents?: () => void;
  /** The last restart was refused because an upload was running. */
  busy?: boolean;
}

export function updateText(s: UpdateState): string {
  switch (s.kind) {
    case "idle":
      return s.note ?? "";
    case "checking":
      return "Checking for updates";
    case "downloading":
      return `Downloading ${s.percent}%`;
    case "ready":
      return "Update ready: restart to install";
    case "error":
      return "Could not check for updates";
    case "upToDate":
      return "Up to date";
    case "available":
      return "";
  }
}

export function UpdateBar({ update, onCheck, onInstall, onDownload = () => {}, onApplyComponents = () => {}, busy }: Props) {
  if (update === null) return null;
  const s = update.state;
  const working = s.kind === "checking" || s.kind === "downloading";
  const text = updateText(s);
  const manual = update.mode === "manual";
  return (
    <footer className="updates">
      <span>Version {update.version}</span>
      {s.kind === "available" && <span className="chip">Version {s.version} is available</span>}
      {update.components?.kind === "available" && <span className="chip">Upgrade available: {update.components.plan.map((p) => `${p.component} ${p.version}`).join(", ")}</span>}
      {update.components?.kind === "available" && (
        <button type="button" onClick={() => onApplyComponents()}>
          Apply upgrade
        </button>
      )}
      {update.components?.kind === "applying" && <span className="chip">{update.components.step}</span>}
      {update.components?.kind === "applied" && <span className="chip">Upgrade installed: {update.components.items.map((p) => `${p.component} ${p.version}`).join(", ")}. It takes effect after a restart.</span>}
      {update.components?.kind === "error" && <span className="chip warn">{update.components.message}</span>}
      {text !== "" && <span className="chip">{text}</span>}
      {s.kind === "ready" && !manual && busy === true && <span className="chip warn">Busy uploading. Try again in a moment.</span>}
      {s.kind === "available" && (
        <>
          <button type="button" onClick={() => onDownload()}>
            Download update
          </button>
          <span className="chip warn">Unsigned installer: Windows may warn. Click More info, then Run anyway. Your data and pairing are kept.</span>
        </>
      )}
      {s.kind === "ready" && !manual && (
        <button type="button" onClick={onInstall}>
          Restart and update
        </button>
      )}
      <button type="button" disabled={working} onClick={onCheck}>
        Check for updates
      </button>
    </footer>
  );
}
