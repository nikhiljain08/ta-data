import type { UpdatePayload } from "../main/ipc";
import type { UpdateState } from "../main/updater";

interface Props {
  update: UpdatePayload | null;
  onCheck: () => void;
  onInstall: () => void;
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
  }
}

export function UpdateBar({ update, onCheck, onInstall, busy }: Props) {
  if (update === null) return null;
  const s = update.state;
  const working = s.kind === "checking" || s.kind === "downloading";
  const text = updateText(s);
  return (
    <footer className="updates">
      <span>Version {update.version}</span>
      {text !== "" && <span className="chip">{text}</span>}
      {s.kind === "ready" && busy === true && <span className="chip warn">Busy uploading. Try again in a moment.</span>}
      {s.kind === "ready" && (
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
