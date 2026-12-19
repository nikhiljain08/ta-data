import Database from "better-sqlite3-multiple-ciphers";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "a0-"));
const f = path.join(dir, "enc.db");
const key = crypto.randomBytes(32).toString("hex");
const SECRET = "ACME-SECRET-LEDGER-NAME";
const out = (k, v) => console.log(k.padEnd(34), v);

// 1. create + insert + read back (raw 32-byte key as hex blob: x'...')
let db = new Database(f);
db.pragma(`key="x'${key}'"`);
db.pragma("journal_mode = WAL");
out("journal_mode", db.pragma("journal_mode", { simple: true }));
out("cipher", db.pragma("cipher", { simple: true }));
db.exec("create table ledger(id integer primary key, name text, bal real)");
const ins = db.prepare("insert into ledger(name,bal) values (?,?)");
db.transaction(() => { for (let i = 0; i < 100; i++) ins.run(`${SECRET}-${i}`, i * 1.5); })();
out("rows written", db.prepare("select count(*) c from ledger").get().c);
db.pragma("wal_checkpoint(TRUNCATE)");
db.close();

// 2. reopen with right key
db = new Database(f); db.pragma(`key="x'${key}'"`);
out("reopen right key row 5", db.prepare("select name from ledger where id=5").get().name);
db.close();

// 3. wrong key
for (const [label, setup] of [
  ["wrong key", (d) => d.pragma(`key="x'${crypto.randomBytes(32).toString("hex")}'"`)],
  ["no key", () => {}],
]) {
  const d = new Database(f);
  try { setup(d); d.prepare("select count(*) c from ledger").get(); out(label, "UNEXPECTED: READ OK"); }
  catch (e) { out(label, `fails: ${e.code} ${e.message}`); }
  d.close();
}

// 4. raw bytes: no plaintext, no SQLite header
const raw = fs.readFileSync(f);
const walFiles = fs.readdirSync(dir);
out("files", walFiles.join(","));
out("header", JSON.stringify(raw.subarray(0, 16).toString("latin1")));
out("starts 'SQLite format 3'", raw.subarray(0, 15).toString() === "SQLite format 3");
out("plaintext secret found in file", raw.includes(SECRET));
out("plaintext 'ledger' (table name)", raw.includes("ledger"));

// 5. WAL file also encrypted? write without checkpoint, read -wal
db = new Database(f); db.pragma(`key="x'${key}'"`); db.pragma("journal_mode = WAL");
db.pragma("wal_autocheckpoint = 0");
db.prepare("insert into ledger(name,bal) values (?,?)").run("WAL-ONLY-PLAINTEXT-CHECK", 1);
const walPath = f + "-wal";
const wal = fs.existsSync(walPath) ? fs.readFileSync(walPath) : Buffer.alloc(0);
out("wal size bytes", wal.length);
out("plaintext in -wal", wal.includes("WAL-ONLY-PLAINTEXT-CHECK"));
// concurrent reader while writer open (WAL)
const r = new Database(f, { readonly: true }); r.pragma(`key="x'${key}'"`);
out("concurrent reader sees rows", r.prepare("select count(*) c from ledger").get().c);
r.close(); db.close();

// 6. speed: 100k rows one transaction
function bench(label, keyed, mode) {
  const p = path.join(dir, `b-${label}-${crypto.randomUUID()}.db`);
  const d = new Database(p);
  if (keyed) d.pragma(`key="x'${key}'"`);
  d.pragma(`journal_mode = ${mode}`);
  d.exec("create table t(id integer primary key, a text, b real, c text)");
  const s = d.prepare("insert into t(a,b,c) values (?,?,?)");
  const t0 = process.hrtime.bigint();
  d.transaction(() => { for (let i = 0; i < 100000; i++) s.run(`name-${i}`, i * 0.37, "Sundry Debtors"); })();
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const t1 = process.hrtime.bigint();
  const n = d.prepare("select count(*), sum(b) from t").get();
  const rms = Number(process.hrtime.bigint() - t1) / 1e6;
  d.close();
  return { label, insert_ms: Math.round(ms), rows_per_s: Math.round(100000 / (ms / 1000)), scan_ms: Math.round(rms), size_kb: Math.round(fs.statSync(p).size / 1024) };
}
for (let run = 1; run <= 3; run++) {
  console.log(`-- run ${run}`);
  console.table([bench("plain-wal", false, "WAL"), bench("keyed-wal", true, "WAL"), bench("plain-delete", false, "DELETE"), bench("keyed-delete", true, "DELETE")]);
}
fs.rmSync(dir, { recursive: true });
