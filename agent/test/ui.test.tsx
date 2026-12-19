// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChooseCompanies } from "../src/renderer/ChooseCompanies";
import { Connect } from "../src/renderer/Connect";
import { Home } from "../src/renderer/Home";
import { UpdateBar } from "../src/renderer/UpdateBar";
import { TallyOff } from "../src/renderer/TallyOff";
import type { ViewModel } from "../src/renderer/types";

afterEach(cleanup);

const co = (o: Partial<ViewModel["companies"][number]> = {}) => ({ guid: "g1", name: "Sharma Traders", status: "Up to date", lastSync: "2 min ago", records: 14203, ...o });
const vm = (o: Partial<ViewModel> = {}): ViewModel => ({ state: "idle", companies: [co()], ...o });

describe("Connect", () => {
  it("sends the typed code", () => {
    const onConnect = vi.fn();
    render(<Connect vm={vm({ state: "unpaired", companies: [] })} onConnect={onConnect} />);
    fireEvent.change(screen.getByLabelText(/code/i), { target: { value: "K7QX-4M2P" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(onConnect).toHaveBeenCalledWith("K7QX-4M2P");
  });

  it("shows the error and keeps the code when the code is rejected", () => {
    const base = vm({ state: "unpaired", companies: [] });
    const { rerender } = render(<Connect vm={base} onConnect={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/code/i), { target: { value: "K7QX-4M2P" } });
    rerender(<Connect vm={{ ...base, error: "That code was not accepted." }} onConnect={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toContain("That code was not accepted.");
    expect((screen.getByLabelText(/code/i) as HTMLInputElement).value).toBe("K7QX-4M2P");
  });
});

describe("ChooseCompanies", () => {
  it("sends the guids of the ticked companies", () => {
    const onChoose = vi.fn();
    const companies = [co({ guid: "a", name: "A" }), co({ guid: "b", name: "B" })];
    render(<ChooseCompanies vm={vm({ state: "choose-companies", companies })} onChoose={onChoose} />);
    fireEvent.click(screen.getByLabelText("B"));
    fireEvent.click(screen.getByRole("button", { name: /start sync for 1 company/i }));
    expect(onChoose).toHaveBeenCalledWith(["b"]);
  });

  it("cannot start with nothing ticked", () => {
    render(<ChooseCompanies vm={vm({ state: "choose-companies" })} onChoose={vi.fn()} />);
    expect((screen.getByRole("button", { name: /start sync/i }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("TallyOff", () => {
  it("lists five steps and Check again calls onRetry", () => {
    const onRetry = vi.fn();
    render(<TallyOff vm={vm({ state: "tally-not-found", companies: [] })} onRetry={onRetry} />);
    expect(within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("Home", () => {
  const handlers = () => ({ onPause: vi.fn(), onResume: vi.fn(), onSyncNow: vi.fn() });

  it("shows Syncing vouchers with a progress bar for a company with progress", () => {
    render(<Home vm={vm({ state: "syncing", companies: [co({ status: "Syncing", progress: 62 })] })} {...handlers()} />);
    expect(screen.getByText("Syncing vouchers")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("62");
  });

  it("shows no progress bar when nothing is syncing", () => {
    render(<Home vm={vm()} {...handlers()} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText("Up to date")).toBeTruthy();
  });

  it("shows a Tally busy chip when Tally is busy", () => {
    render(<Home vm={vm({ state: "tally-busy" })} {...handlers()} />);
    expect(screen.getByText("Tally busy")).toBeTruthy();
  });

  it("turns Pause into Resume when paused", () => {
    const h = handlers();
    const { rerender } = render(<Home vm={vm()} {...h} />);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(h.onPause).toHaveBeenCalled();
    rerender(<Home vm={vm({ state: "paused" })} {...h} />);
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(h.onResume).toHaveBeenCalled();
  });

  it("Sync now calls onSyncNow", () => {
    const h = handlers();
    render(<Home vm={vm()} {...h} />);
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    expect(h.onSyncNow).toHaveBeenCalled();
  });
});

describe("UpdateBar", () => {
  const props = (state: object, o: object = {}) => ({ update: { state, version: "1.4.2" } as never, onCheck: vi.fn(), onInstall: vi.fn(), ...o });
  it("shows the version and Up to date", () => {
    render(<UpdateBar {...props({ kind: "upToDate" })} />);
    expect(screen.getByText("Version 1.4.2")).toBeTruthy();
    expect(screen.getByText("Up to date")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Restart and update" })).toBeNull();
  });
  it("shows Checking and disables the check button", () => {
    render(<UpdateBar {...props({ kind: "checking" })} />);
    expect(screen.getByText("Checking for updates")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Check for updates" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("shows Downloading with percent", () => {
    render(<UpdateBar {...props({ kind: "downloading", percent: 40 })} />);
    expect(screen.getByText("Downloading 40%")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Check for updates" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("shows the ready text and a working restart button", () => {
    const p = props({ kind: "ready", version: "1.5.0" });
    render(<UpdateBar {...p} />);
    expect(screen.getByText("Update ready: restart to install")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Restart and update" }));
    expect(p.onInstall).toHaveBeenCalled();
  });
  it("shows the error text and lets the user check again", () => {
    const p = props({ kind: "error", message: "Could not check for updates." });
    render(<UpdateBar {...p} />);
    expect(screen.getByText("Could not check for updates")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(p.onCheck).toHaveBeenCalled();
  });
  it("shows the dev note for idle", () => {
    render(<UpdateBar {...props({ kind: "idle", note: "Updates are off in dev builds." })} />);
    expect(screen.getByText("Updates are off in dev builds.")).toBeTruthy();
  });
  it("tells the user to try again when the restart was busy", () => {
    render(<UpdateBar {...props({ kind: "ready", version: "1.5.0" })} busy />);
    expect(screen.getByText("Busy uploading. Try again in a moment.")).toBeTruthy();
  });
  it("manual mode: available shows the version, a Download update button, the unsigned note, and no restart button", () => {
    const p = { ...props({ kind: "available", version: "0.1.9", url: "https://x" }), onDownload: vi.fn() };
    p.update = { state: { kind: "available", version: "0.1.9", url: "https://x" }, version: "0.1.3", mode: "manual" } as never;
    render(<UpdateBar {...p} />);
    expect(screen.getByText("Version 0.1.9 is available")).toBeTruthy();
    expect(screen.getByText("Unsigned installer: Windows may warn. Click More info, then Run anyway. Your data and pairing are kept.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Restart and update" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Download update" }));
    expect(p.onDownload).toHaveBeenCalledTimes(1);
    expect(p.onDownload.mock.calls[0]).toEqual([]);
  });
  it("manual mode: other states show no Download button and no unsigned note", () => {
    for (const state of [{ kind: "upToDate" }, { kind: "checking" }, { kind: "error", message: "x" }, { kind: "idle" }]) {
      const { unmount } = render(<UpdateBar update={{ state, version: "0.1.3", mode: "manual" } as never} onCheck={vi.fn()} onInstall={vi.fn()} onDownload={vi.fn()} />);
      expect(screen.queryByRole("button", { name: "Download update" })).toBeNull();
      expect(screen.queryByText(/Unsigned installer/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Restart and update" })).toBeNull();
      unmount();
    }
  });
  it("manual mode never shows Restart and update, even if a ready state arrived", () => {
    render(<UpdateBar update={{ state: { kind: "ready", version: "0.1.9" }, version: "0.1.3", mode: "manual" } as never} onCheck={vi.fn()} onInstall={vi.fn()} onDownload={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Restart and update" })).toBeNull();
  });
  it("auto mode keeps the restart button and has no Download button", () => {
    render(<UpdateBar update={{ state: { kind: "ready", version: "1.5.0" }, version: "1.4.2", mode: "auto" } as never} onCheck={vi.fn()} onInstall={vi.fn()} onDownload={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Restart and update" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download update" })).toBeNull();
  });
  it("shows only the version before the first update push", () => {
    render(<UpdateBar update={null} onCheck={vi.fn()} onInstall={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Rule 0", () => {
  it("offers no button that writes to Tally", () => {
    const allowed = /^(Connect|Back|Start sync.*|Check again|Pause|Resume|Sync now|Open dashboard|Check for updates|Restart and update|Download update)$/;
    const h = { onPause: vi.fn(), onResume: vi.fn(), onSyncNow: vi.fn() };
    const screens = [
      <Connect key="c" vm={vm({ state: "unpaired" })} onConnect={vi.fn()} />,
      <ChooseCompanies key="s" vm={vm({ state: "choose-companies" })} onChoose={vi.fn()} />,
      <TallyOff key="t" vm={vm({ state: "tally-not-found" })} onRetry={vi.fn()} />,
      <Home key="h" vm={vm()} {...h} />,
      <Home key="h2" vm={vm({ state: "paused" })} {...h} />,
    ];
    for (const s of screens) {
      const { unmount } = render(s);
      for (const b of screen.getAllByRole("button")) expect(b.textContent ?? "").toMatch(allowed);
      unmount();
    }
  });

  it("shows no token or secret field", () => {
    const { container } = render(<Connect vm={vm({ state: "unpaired" })} onConnect={vi.fn()} />);
    expect(container.querySelector("input[type=password]")).toBeNull();
  });
});

describe("App", () => {
  it("picks the screen from the state and turns progress into a percentage", async () => {
    const { toViewModel, screenFor } = await import("../src/renderer/App");
    expect(screenFor("unpaired")).toBe("connect");
    expect(screenFor("tally-not-found")).toBe("tally-off");
    expect(screenFor("choose-companies")).toBe("choose");
    for (const s of ["syncing", "idle", "paused", "tally-busy"] as const) expect(screenFor(s)).toBe("home");
    const m = toViewModel(
      { state: "syncing", companies: [{ guid: "g", name: "A", booksFrom: "20200401" }], selected: ["g"] },
      { g: { done: 1, total: 4 } },
    );
    expect(m.companies[0]?.progress).toBe(25);
    expect(m.companies[0]?.status).toBe("Syncing");
  });
});
