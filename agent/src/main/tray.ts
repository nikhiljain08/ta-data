import { Menu, Tray, nativeImage, type NativeImage } from "electron";
import type { AgentState } from "./controller";
import { TRAY_ICONS } from "./tray-icon";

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

/** One image with a drawing per display scale, so Windows never has to shrink or stretch the icon. */
export function trayImage(): NativeImage {
  const image = nativeImage.createEmpty();
  for (const i of TRAY_ICONS) image.addRepresentation({ scaleFactor: i.scale, width: i.size, height: i.size, dataURL: i.dataUrl });
  return image;
}

export function createTray(ctl: TrayControl, openDashboard: () => void, quit: () => void): Tray {
  const tray = new Tray(trayImage());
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
