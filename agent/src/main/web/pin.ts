import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const PIN_RE = /^\d{4,12}$/;
const MAX_FAILS = 5;
const LOCK_MS = [60_000, 300_000, 900_000];

export const isValidPin = (p: unknown): p is string => typeof p === "string" && PIN_RE.test(p);

/**
 * The PIN for the local website. Only a salted scrypt hash is kept on disk. Wrong tries are counted in memory:
 * five in a row lock sign-in for a minute, then five, then fifteen minutes. A restart clears the count, not the PIN.
 */
export class PinStore {
  private fails = 0;
  private locks = 0;
  private lockedUntil = 0;

  constructor(
    private readonly path: string,
    private readonly now: () => number = Date.now,
  ) {}

  has(): boolean {
    return existsSync(this.path);
  }

  /** Seconds left of a lock, 0 when sign-in is open. */
  lockedFor(): number {
    return Math.max(0, Math.ceil((this.lockedUntil - this.now()) / 1000));
  }

  /** Wrong tries left before the next lock. */
  triesLeft(): number {
    return MAX_FAILS - this.fails;
  }

  set(pin: string): void {
    if (!isValidPin(pin)) throw new Error("A PIN is 4 to 12 digits.");
    const salt = randomBytes(16);
    writeFileSync(this.path, JSON.stringify({ salt: salt.toString("hex"), hash: scryptSync(pin, salt, 32).toString("hex") }), { mode: 0o600 });
    this.fails = 0;
  }

  clear(): void {
    rmSync(this.path, { force: true });
    this.fails = 0;
  }

  /** false for a wrong PIN and while locked; check lockedFor() to tell them apart. */
  verify(pin: unknown): boolean {
    if (!this.has() || this.lockedFor() > 0) return false;
    let ok = false;
    if (isValidPin(pin)) {
      try {
        const { salt, hash } = JSON.parse(readFileSync(this.path, "utf8")) as { salt: string; hash: string };
        ok = timingSafeEqual(scryptSync(pin, Buffer.from(salt, "hex"), 32), Buffer.from(hash, "hex"));
      } catch {
        ok = false;
      }
    }
    if (ok) {
      this.fails = 0;
      this.locks = 0;
      return true;
    }
    if (++this.fails >= MAX_FAILS) {
      this.lockedUntil = this.now() + (LOCK_MS[Math.min(this.locks++, LOCK_MS.length - 1)] as number);
      this.fails = 0;
    }
    return false;
  }
}
