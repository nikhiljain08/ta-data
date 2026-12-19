import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { openStore, type LocalStore } from "./store/local-store";

/** Backup file: MAGIC | log2(scrypt N) | salt | iv | AES-256-GCM(key 32 bytes + database file) | tag. */
const MAGIC = Buffer.from("TSBK1");
const SALT = 16;
const IV = 12;
const TAG = 16;
const MIN_LOG_N = 14;
const MAX_LOG_N = 20;
const DEFAULT_LOG_N = 17;
const HEAD = MAGIC.length + 1 + SALT + IV;
export const MIN_PASSPHRASE = 8;
export const MAX_PASSPHRASE = 256;
/** The file is held in memory while it is encrypted or decrypted. */
const MAX_DB_BYTES = 1024 ** 3;

/** The message is safe to show in the window. */
export class BackupError extends Error {}

const BAD_FILE = "Wrong passphrase, or this is not a TallySync backup.";

function derive(passphrase: string, salt: Buffer, logN: number): Buffer {
  return scryptSync(passphrase.normalize("NFC"), salt, 32, { N: 2 ** logN, r: 8, p: 1, maxmem: 2 ** logN * 8 * 128 * 2 });
}

function checkPassphrase(p: string): void {
  if (p.length < MIN_PASSPHRASE) throw new BackupError(`The passphrase needs at least ${MIN_PASSPHRASE} characters.`);
  if (p.length > MAX_PASSPHRASE) throw new BackupError("The passphrase is too long.");
}

export function encryptBackup(passphrase: string, keyHex: string, db: Buffer, logN = DEFAULT_LOG_N): Buffer {
  checkPassphrase(passphrase);
  if (!/^[0-9a-f]{64}$/.test(keyHex)) throw new Error("database key must be 64 hex characters");
  if (db.length > MAX_DB_BYTES) throw new BackupError("The database is too large to back up.");
  const salt = randomBytes(SALT);
  const iv = randomBytes(IV);
  const head = Buffer.concat([MAGIC, Buffer.from([logN]), salt, iv]);
  const c = createCipheriv("aes-256-gcm", derive(passphrase, salt, logN), iv);
  c.setAAD(head);
  const body = Buffer.concat([c.update(Buffer.from(keyHex, "hex")), c.update(db), c.final()]);
  return Buffer.concat([head, body, c.getAuthTag()]);
}

export function decryptBackup(passphrase: string, file: Buffer): { keyHex: string; db: Buffer } {
  if (file.length < HEAD + 32 + TAG || !file.subarray(0, MAGIC.length).equals(MAGIC)) throw new BackupError(BAD_FILE);
  const logN = file[MAGIC.length] as number;
  // The cost comes from the file, so it is bounded: a crafted file must not ask for gigabytes.
  if (logN < MIN_LOG_N || logN > MAX_LOG_N) throw new BackupError(BAD_FILE);
  const head = file.subarray(0, HEAD);
  const salt = head.subarray(MAGIC.length + 1, MAGIC.length + 1 + SALT);
  const iv = head.subarray(HEAD - IV);
  try {
    const d = createDecipheriv("aes-256-gcm", derive(passphrase, salt, logN), iv);
    d.setAAD(head);
    d.setAuthTag(file.subarray(file.length - TAG));
    const plain = Buffer.concat([d.update(file.subarray(HEAD, file.length - TAG)), d.final()]);
    return { keyHex: plain.subarray(0, 32).toString("hex"), db: plain.subarray(32) };
  } catch {
    throw new BackupError(BAD_FILE);
  }
}

/** Snapshots the open store and writes the encrypted backup to `outPath` (never a half-written file). */
export function createBackup(o: { store: Pick<LocalStore, "snapshotTo">; keyHex: string; passphrase: string; outPath: string; workDir: string; logN?: number }): void {
  checkPassphrase(o.passphrase);
  mkdirSync(o.workDir, { recursive: true });
  const snap = join(o.workDir, "backup-snapshot.tmp");
  try {
    o.store.snapshotTo(snap);
    if (statSync(snap).size > MAX_DB_BYTES) throw new BackupError("The database is too large to back up.");
    const out = encryptBackup(o.passphrase, o.keyHex, readFileSync(snap), o.logN);
    const tmp = `${o.outPath}.part`;
    writeFileSync(tmp, out, { mode: 0o600 });
    renameSync(tmp, o.outPath);
  } finally {
    rmSync(snap, { force: true });
  }
}

export interface PreparedRestore {
  tmpPath: string;
  keyHex: string;
}

/**
 * Decrypts a backup next to the live database and proves it opens with its own key and is not from a newer app.
 * Nothing live is touched, so it is safe to call while the agent runs.
 */
export function prepareRestore(o: { passphrase: string; inPath: string; dbPath: string }): PreparedRestore {
  if (statSync(o.inPath).size > MAX_DB_BYTES + HEAD + 32 + TAG) throw new BackupError(BAD_FILE);
  const { keyHex, db } = decryptBackup(o.passphrase, readFileSync(o.inPath));
  const tmpPath = `${o.dbPath}.restore`;
  rmSync(tmpPath, { force: true });
  writeFileSync(tmpPath, db, { mode: 0o600 });
  let s: LocalStore | undefined;
  try {
    s = openStore({ path: tmpPath, keyHex });
  } catch {
    rmSync(tmpPath, { force: true });
    throw new BackupError("This backup cannot be opened by this version of the agent.");
  } finally {
    s?.close();
    rmSync(`${tmpPath}-wal`, { force: true });
    rmSync(`${tmpPath}-shm`, { force: true });
  }
  return { tmpPath, keyHex };
}

/**
 * Swaps the restored database in. The agent must have closed its database first.
 * The old database and key file stay beside the new ones as `.pre-restore`; any failure puts them back.
 */
export async function applyRestore(o: { prepared: PreparedRestore; dbPath: string; keyPath: string; storeKey: (keyHex: string) => Promise<void> }): Promise<void> {
  const parts = [o.dbPath, `${o.dbPath}-wal`, `${o.dbPath}-shm`, o.keyPath];
  const moved: string[] = [];
  const rollback = (): void => {
    rmSync(o.dbPath, { force: true });
    for (const p of moved) {
      rmSync(p, { force: true });
      renameSync(`${p}.pre-restore`, p);
    }
  };
  for (const p of parts) {
    if (!existsSync(p)) continue;
    rmSync(`${p}.pre-restore`, { force: true });
    renameSync(p, `${p}.pre-restore`);
    moved.push(p);
  }
  try {
    mkdirSync(dirname(o.dbPath), { recursive: true });
    renameSync(o.prepared.tmpPath, o.dbPath);
    await o.storeKey(o.prepared.keyHex);
  } catch (e) {
    rollback();
    throw e;
  }
}
