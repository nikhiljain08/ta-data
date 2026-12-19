import { Menu, Tray, nativeImage } from "electron";
import type { AgentState } from "./controller";
import { TRAY_ICON_DATA_URL } from "./tray-icon";

/** What the tray needs from the Controller. */
export interface TrayControl {
  readonly state: AgentState;
  pause(): void;
  resume(): void;
  syncNow(): void;
  on(ev: "state", fn: (e: unknown) => void): void;
}

const LABEL: Record<AgentState, string> = {
  "tally-not-found": "Tally not found",
  "choose-companies": "Choose companies",
  syncing: "Syncing",
  idle: "Up to date",
  paused: "Paused",
  "tally-busy": "Tally busy",
};

export function createTray(ctl: TrayControl, openDashboard: () => void, quit: () => void): Tray {
  const tray = new Tray(nativeImage.createFromDataURL(TRAY_ICON_DATA_URL));
  const refresh = (): void => {
    const paused = ctl.state === "paused";
    tray.setToolTip(`TallySync: ${LABEL[ctl.state]}`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: LABEL[ctl.state], enabled: false },
        { label: "Open dashboard", click: openDashboard },
        { label: paused ? "Resume" : "Pause", click: () => (paused ? ctl.resume() : ctl.pause()) },
        { label: "Sync now", click: () => ctl.syncNow() },
        { type: "separator" },
        { label: "Quit", click: quit },
      ]),
    );
  };
  ctl.on("state", refresh);
  tray.on("click", openDashboard);
  refresh();
  return tray;
}
