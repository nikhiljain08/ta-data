import { Menu, Tray, nativeImage } from "electron";
import type { AgentState } from "./controller";

/** What the tray needs from the Controller. */
export interface TrayControl {
  readonly state: AgentState;
  pause(): void;
  resume(): void;
  syncNow(): void;
  on(ev: "state", fn: (e: unknown) => void): void;
}

const LABEL: Record<AgentState, string> = {
  unpaired: "Not connected",
  "tally-not-found": "Tally not found",
  "choose-companies": "Choose companies",
  syncing: "Syncing",
  idle: "Up to date",
  paused: "Paused",
  "tally-busy": "Tally busy",
};

export function createTray(ctl: TrayControl, showWindow: () => void, quit: () => void): Tray {
  // The real icon is added with the installer (Task 10); an empty image keeps the tray working until then.
  const tray = new Tray(nativeImage.createEmpty());
  const refresh = (): void => {
    const paused = ctl.state === "paused";
    tray.setToolTip(`TallySync: ${LABEL[ctl.state]}`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: LABEL[ctl.state], enabled: false },
        { label: "Open", click: showWindow },
        { label: paused ? "Resume" : "Pause", click: () => (paused ? ctl.resume() : ctl.pause()) },
        { label: "Sync now", click: () => ctl.syncNow() },
        { type: "separator" },
        { label: "Quit", click: quit },
      ]),
    );
  };
  ctl.on("state", refresh);
  tray.on("click", showWindow);
  refresh();
  return tray;
}
