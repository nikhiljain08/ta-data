import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { RemoteAccessCard, RemoteSettings } from "@/components/agent/remote-access";
import { AgentCardView } from "@/components/agent/sync-panels";
import type { AgentSnapshot, RemoteAccess } from "@/components/agent-panel";

const off: RemoteAccess = { on: false, host: "", port: 47651, devices: [] };
const on: RemoteAccess = { ...off, on: true, host: "pc.tail1.ts.net", devices: [{ id: "a", name: "iPhone", login: "me@example.com", created: 1, seen: Date.now() }] };
const call = async () => null;

describe("remote access", () => {
  it("off without a PIN: says what to do first, no form", () => {
    const m = html(<RemoteAccessCard r={off} pinSet={false} call={call} />);
    expect(m).toContain("Set a sign-in PIN of at least 6 digits");
    expect(m).not.toContain("<form");
  });
  it("off: the steps with this computer's real port", () => {
    const m = html(<RemoteAccessCard r={off} pinSet call={call} />);
    expect(m).toContain("tailscale serve --bg 47651");
    expect(m).toContain("Turn on remote access");
  });
  it("on: address, devices, and ways out", () => {
    const m = html(<RemoteAccessCard r={on} pinSet call={call} />);
    expect(m).toContain("https://pc.tail1.ts.net");
    expect(m).toContain("me@example.com");
    expect(m).toContain("Turn off remote access");
    expect(m).not.toContain("Sign out all devices"); // one device has its own button
  });
  it("another device: no Pause, no settings, a way to sign out", () => {
    const s: AgentSnapshot = { state: "idle", companies: [], selected: ["g"], progress: {}, remote: true };
    const m = html(<AgentCardView s={s} onAct={() => undefined} />);
    expect(m).toContain("Sync now");
    expect(m).not.toContain("Pause");
    expect(html(<RemoteSettings onLock={() => undefined} />)).toContain("Sign out this device");
  });
});
