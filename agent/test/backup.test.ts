import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyRestore, BackupError, createBackup, decryptBackup, encryptBackup, prepareRestore } from "../src/main/backup";
import { openStore, type LocalStore } from "../src/main/store/local-store";

const KEY = "ab".repeat(32);
const PASS = "correct horse battery";
const FAST = 14;
const dir = () => mkdtempSync(join(tmpdir(), "backup-"));
const opened: LocalStore[] = [];
afterEach(() => void opened.splice(0).forEach((s) => s.close()));

function storeWithData(path: string, key = KEY): LocalStore {
  const s = openStore({ path, keyHex: key });
  opened.push(s);
  s.upsertCompany({ guid: "g1", name: "Acme", booksFrom: "20240401" });
  s.writeBatch({ company_guid: "g1", entity: "ledgers", records: [{ name: "Cash", guid: "l1", alter_id: 3, parent: "Cash-in-Hand" }], max_alter_id: 3 });
  return s;
}
const companies = (s: LocalStore) => (s.selectAll("SELECT name FROM companies") as { name: string }[]).map((r) => r.name);

describe("encryptBackup / decryptBackup", () => {
  it("round-trips the key and the bytes", () => {
    const db = Buffer.from("not a real database but bytes");
    const out = decryptBackup(PASS, encryptBackup(PASS, KEY, db, FAST));
    expect(out.keyHex).toBe(KEY);
    expect(out.db.equals(db)).toBe(true);
  });
  it("shows neither the key nor the data in the file", () => {
    const f = encryptBackup(PASS, KEY, Buffer.from("SECRET-LEDGER-NAME"), FAST);
    expect(f.includes(Buffer.from("SECRET-LEDGER-NAME"))).toBe(false);
    expect(f.includes(Buffer.from(KEY, "hex"))).toBe(false);
  });
  it("two backups of the same data differ (fresh salt and iv)", () => {
    expect(encryptBackup(PASS, KEY, Buffer.from("x"), FAST).equals(encryptBackup(PASS, KEY, Buffer.from("x"), FAST))).toBe(false);
  });
  it("a wrong passphrase, a flipped byte and a truncated file all give the same safe message", () => {
    const f = encryptBackup(PASS, KEY, Buffer.from("data"), FAST);
    const flipped = Buffer.from(f);
    flipped[f.length - 20] = (flipped[f.length - 20] as number) ^ 1;
    for (const bad of [() => decryptBackup("another passphrase", f), () => decryptBackup(PASS, flipped), () => decryptBackup(PASS, f.subarray(0, 30)), () => decryptBackup(PASS, Buffer.from("hello"))]) {
      expect(bad).toThrow(BackupError);
      expect(bad).toThrow(/Wrong passphrase/);
    }
  });
  it("a header with a changed cost is rejected (it is authenticated, and bounded)", () => {
    const f = Buffer.from(encryptBackup(PASS, KEY, Buffer.from("data"), FAST));
    f[5] = 30;
    expect(() => decryptBackup(PASS, f)).toThrow(/Wrong passphrase/);
    f[5] = FAST + 1;
    expect(() => decryptBackup(PASS, f)).toThrow(/Wrong passphrase/);
  });
  it("refuses a short passphrase before doing any work", () => {
    expect(() => encryptBackup("short", KEY, Buffer.from("x"), FAST)).toThrow(/at least 8/);
  });
});

describe("createBackup and restore", () => {
  it("backs up a live store and restores it over a different one", async () => {
    const d = dir();
    const src = storeWithData(join(d, "tally.db"));
    const out = join(d, "b.tsbak");
    createBackup({ store: src, keyHex: KEY, passphrase: PASS, outPath: out, workDir: d, logN: FAST });
    expect(existsSync(out)).toBe(true);
    expect(readdirSync(d).filter((n) => n.endsWith(".tmp") || n.endsWith(".part"))).toEqual([]);
    expect(readFileSync(out).includes(Buffer.from("Acme"))).toBe(false);

    const d2 = dir();
    const dbPath = join(d2, "tally.db");
    const keyPath = join(d2, "db.key");
    const other = "cd".repeat(32);
    storeWithData(dbPath, other).close();
    opened.pop();
    writeFileSync(keyPath, "old-wrapped-key");
    const prepared = prepareRestore({ passphrase: PASS, inPath: out, dbPath });
    expect(prepared.keyHex).toBe(KEY);
    let stored = "";
    await applyRestore({ prepared, dbPath, keyPath, storeKey: async (k) => void ((stored = k), writeFileSync(keyPath, "new-wrapped-key")) });
    expect(stored).toBe(KEY);
    expect(readFileSync(`${keyPath}.pre-restore`, "utf8")).toBe("old-wrapped-key");
    expect(existsSync(`${dbPath}.pre-restore`)).toBe(true);
    const back = openStore({ path: dbPath, keyHex: KEY });
    opened.push(back);
    expect(companies(back)).toEqual(["Acme"]);
    expect((back.selectAll("SELECT name FROM ledgers")[0] as { name: string }).name).toBe("Cash");
  });

  it("prepareRestore with the wrong passphrase touches nothing", () => {
    const d = dir();
    const src = storeWithData(join(d, "tally.db"));
    const out = join(d, "b.tsbak");
    createBackup({ store: src, keyHex: KEY, passphrase: PASS, outPath: out, workDir: d, logN: FAST });
    expect(() => prepareRestore({ passphrase: "wrong passphrase", inPath: out, dbPath: join(d, "other.db") })).toThrow(/Wrong passphrase/);
    expect(existsSync(join(d, "other.db.restore"))).toBe(false);
  });

  it("a backup that is not a database is refused and leaves no temp file", () => {
    const d = dir();
    const out = join(d, "b.tsbak");
    writeFileSync(out, encryptBackup(PASS, KEY, Buffer.from("this is not sqlite"), FAST));
    expect(() => prepareRestore({ passphrase: PASS, inPath: out, dbPath: join(d, "tally.db") })).toThrow(/cannot be opened/);
    expect(existsSync(join(d, "tally.db.restore"))).toBe(false);
  });

  it("if saving the key fails, the old database and key come back", async () => {
    const d = dir();
    const src = storeWithData(join(d, "tally.db"));
    const out = join(d, "b.tsbak");
    createBackup({ store: src, keyHex: KEY, passphrase: PASS, outPath: out, workDir: d, logN: FAST });
    const d2 = dir();
    const dbPath = join(d2, "tally.db");
    const keyPath = join(d2, "db.key");
    const other = "cd".repeat(32);
    storeWithData(dbPath, other).close();
    opened.pop();
    writeFileSync(keyPath, "old-wrapped-key");
    const prepared = prepareRestore({ passphrase: PASS, inPath: out, dbPath });
    await expect(applyRestore({ prepared, dbPath, keyPath, storeKey: async () => { throw new Error("no dpapi"); } })).rejects.toThrow("no dpapi");
    expect(readFileSync(keyPath, "utf8")).toBe("old-wrapped-key");
    const kept = openStore({ path: dbPath, keyHex: other });
    opened.push(kept);
    expect(companies(kept)).toEqual(["Acme"]);
  });
});
