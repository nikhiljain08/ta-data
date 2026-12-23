import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { PinStore } from "./pin";

/** A remote visitor has only the PIN to stop them, so it must be longer than on this computer. */
export const REMOTE_PIN_MIN = 6;
export const REMOTE_COOKIE = "__Host-ts_remote";
type RequestHeaders = Record<string, string | string[] | undefined>;
const DEVICE_TTL_MS = 30 * 86_400_000;
const SEEN_EVERY_MS = 5 * 60_000;
const MAX_DEVICES = 20;
const HOST_RE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ts\.net$/;

export interface RemoteDevice {
  id: string;
  /** Kind of device, from the browser. A hint for the owner, never used to decide anything. */
  name: string;
  /** Tailscale account, set by Tailscale itself. */
  login: string;
  created: number;
  seen: number;
}
interface Saved {
  on: boolean;
  host: string;
  devices: (RemoteDevice & { hash: string })[];
}
export interface RemoteInfo {
  on: boolean;
  host: string;
  /** The port to give to `tailscale serve`. */
  port: number;
  devices: RemoteDevice[];
}

/** "https://My-PC.tail1.ts.net/" -> "my-pc.tail1.ts.net"; null when it is not a Tailscale name. */
export function cleanHost(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const h = v.trim().toLowerCase().replace(/^https:\/\//, "").replace(/\/$/, "").replace(/\.$/, "");
  return HOST_RE.test(h) ? h : null;
}

/**
 * True when the request came through a tunnel or proxy, whatever Host it claims. Tailscale passes the caller's Host on
 * unchanged, so a device could say "127.0.0.1" and look like this computer; these headers are set by the proxy itself.
 */
export function cameThroughProxy(h: RequestHeaders): boolean {
  return Object.keys(h).some((k) => /^(?:x-forwarded-|x-real-ip$|forwarded$|via$|tailscale-|cf-|ngrok-)/.test(k));
}

/** The Tailscale account behind a proxied request, or null when it did not come from a person's device over a private `tailscale serve`. */
export function tailscaleLogin(h: RequestHeaders): string | null {
  // Funnel is the public internet. Never allowed (D72).
  if (Object.keys(h).some((k) => k.startsWith("tailscale-funnel"))) return null;
  if (h["x-forwarded-proto"] !== undefined && h["x-forwarded-proto"] !== "https") return null;
  const l = h["tailscale-user-login"];
  return typeof l === "string" && l !== "" && l.length <= 320 ? l : null;
}

export function deviceName(ua: string | undefined): string {
  const u = ua ?? "";
  return /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? (/Mobile/.test(u) ? "Android phone" : "Android tablet") : /Windows/.test(u) ? "Windows computer" : /Macintosh/.test(u) ? "Mac" : /Linux/.test(u) ? "Linux computer" : "Device";
}

const sha = (s: string): string => createHash("sha256").update(s).digest("hex");

/** Remote access (D72): whether it is on, the one name it answers to, and the devices that signed in. Only hashes of their tokens are kept. */
export class RemoteStore {
  private data: Saved = { on: false, host: "", devices: [] };
  /** Same PIN as on this computer, but its own count of wrong tries: a remote guesser must not lock the owner out here. */
  readonly pin: PinStore;

  constructor(
    private readonly path: string,
    pinPath: string,
    private readonly now: () => number = Date.now,
  ) {
    this.pin = new PinStore(pinPath, now);
    try {
      const d = JSON.parse(readFileSync(path, "utf8")) as Partial<Saved>;
      const host = cleanHost(d.host);
      // Anything unexpected in the file means off.
      if (typeof d.on === "boolean" && host !== null && Array.isArray(d.devices) && d.devices.every((x) => typeof x.hash === "string" && x.hash.length === 64 && typeof x.created === "number")) this.data = { on: d.on, host, devices: d.devices };
    } catch {
      // No file yet.
    }
  }

  private save(next: Saved): void {
    writeFileSync(this.path, JSON.stringify(next), { mode: 0o600 });
    this.data = next;
  }

  get on(): boolean {
    return this.data.on && this.pin.has();
  }
  /** Is this the name the owner allowed? */
  hostOk(host: string | undefined): boolean {
    return this.on && host?.toLowerCase() === this.data.host;
  }
  info(port: number): RemoteInfo {
    return { on: this.on, host: this.data.host, port, devices: this.live().map(({ hash: _h, ...d }) => d).sort((a, b) => b.seen - a.seen) };
  }
  private live(): Saved["devices"] {
    return this.data.devices.filter((d) => this.now() - d.created < DEVICE_TTL_MS);
  }

  turnOn(host: string): void {
    this.save({ on: true, host, devices: host === this.data.host && this.data.on ? this.live() : [] });
  }
  turnOff(): void {
    // In memory first: a disk that cannot be written must not keep the door open while the app runs.
    this.data = { ...this.data, on: false, devices: [] };
    this.save(this.data);
  }
  /** Signs out one device, or all of them. */
  signOut(id?: string): void {
    this.data = { ...this.data, devices: id === undefined ? [] : this.data.devices.filter((d) => d.id !== id) };
    this.save(this.data);
  }

  /** The token for a new device's cookie. */
  add(name: string, login: string): string {
    const token = randomBytes(32).toString("hex");
    const t = this.now();
    const devices = [...this.live(), { id: randomBytes(8).toString("hex"), name, login, created: t, seen: t, hash: sha(token) }];
    this.save({ ...this.data, devices: devices.slice(-MAX_DEVICES) });
    return token;
  }
  /** The signed-in device with this cookie, for the same Tailscale account that signed in. */
  find(token: string | undefined, login: string): RemoteDevice | null {
    if (token === undefined || !this.on) return null;
    const h = Buffer.from(sha(token));
    const d = this.live().find((x) => timingSafeEqual(Buffer.from(x.hash), h) && x.login === login);
    if (d === undefined) return null;
    if (this.now() - d.seen > SEEN_EVERY_MS) {
      d.seen = this.now();
      try {
        this.save(this.data);
      } catch {
        // "Last seen" is not worth failing a page for.
      }
    }
    return d;
  }
}
