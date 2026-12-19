import { createReadStream, createWriteStream, mkdirSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { createGunzip } from "node:zlib";

export class UnpackError extends Error {}

export interface UnpackLimits {
  maxBytes: number;
  maxFiles: number;
}

const field = (b: Buffer, from: number, len: number): string => {
  const s = b.subarray(from, from + len);
  const end = s.indexOf(0);
  return s.subarray(0, end === -1 ? len : end).toString("utf8");
};

/** A path is safe if it is relative, has no `..`, no drive or stream syntax and no backslashes. */
export function safeRelative(name: string): string {
  const n = name.replace(/\/+$/, "");
  if (n === "" || n.startsWith("/") || /[\\:\0]/.test(n) || n.split("/").some((p) => p === ".." || p === "" || p === ".")) throw new UnpackError("Unsafe path in package.");
  return n;
}

/** Unpacks a .tar.gz into `dest` (which must be new). Files and folders only; links, devices and oversize packages are refused. */
export async function unpackTarGz(file: string, dest: string, limits: UnpackLimits): Promise<number> {
  const root = resolve(dest);
  mkdirSync(root, { recursive: true });
  let pending: Buffer = Buffer.alloc(0);
  let remaining = 0;
  let pad = 0;
  let out: ReturnType<typeof createWriteStream> | null = null;
  let skip = false;
  let total = 0;
  let files = 0;
  let ended = false;

  const closeOut = (): Promise<void> =>
    new Promise((res, rej) => {
      if (out === null) return res();
      const o = out;
      out = null;
      o.once("error", rej);
      o.end(() => res());
    });

  const gz = createReadStream(file).pipe(createGunzip());
  for await (const chunk of gz as AsyncIterable<Buffer>) {
    pending = pending.length === 0 ? chunk : Buffer.concat([pending, chunk]);
    for (;;) {
      if (remaining > 0 || pad > 0) {
        if (remaining > 0) {
          const take = Math.min(remaining, pending.length);
          if (take === 0) break;
          if (out !== null && !skip) await new Promise<void>((res, rej) => out!.write(pending.subarray(0, take), (e) => (e ? rej(e) : res())));
          pending = pending.subarray(take);
          remaining -= take;
          if (remaining > 0) break;
          await closeOut();
        }
        const p = Math.min(pad, pending.length);
        pending = pending.subarray(p);
        pad -= p;
        if (pad > 0) break;
        continue;
      }
      if (pending.length < 512) break;
      const h = pending.subarray(0, 512);
      pending = pending.subarray(512);
      if (h.every((x) => x === 0)) {
        ended = true;
        continue;
      }
      if (ended) throw new UnpackError("Data after the end of the package.");
      const type = String.fromCharCode(h[156] === 0 ? 48 : (h[156] as number));
      const sizeText = field(h, 124, 12).trim();
      if (!/^[0-7]*$/.test(sizeText)) throw new UnpackError("Bad size in package.");
      const size = sizeText === "" ? 0 : parseInt(sizeText, 8);
      if (!Number.isSafeInteger(size) || size < 0) throw new UnpackError("Bad size in package.");
      pad = (512 - (size % 512)) % 512;
      if (type === "x" || type === "g") {
        remaining = size;
        skip = true;
        out = null;
        if (size > 65_536) throw new UnpackError("Package header too large.");
        continue;
      }
      const prefix = field(h, 345, 155);
      const name = safeRelative(prefix === "" ? field(h, 0, 100) : `${prefix}/${field(h, 0, 100)}`);
      const target = join(root, ...name.split("/"));
      if (target !== root && !target.startsWith(root + sep)) throw new UnpackError("Unsafe path in package.");
      if (type === "5") {
        mkdirSync(target, { recursive: true });
        remaining = 0;
        pad = 0;
        continue;
      }
      if (type !== "0") throw new UnpackError("Package has an entry that is not a plain file or folder.");
      total += size;
      files += 1;
      if (total > limits.maxBytes || files > limits.maxFiles) throw new UnpackError("Package is larger than allowed.");
      mkdirSync(dirname(target), { recursive: true });
      skip = false;
      out = createWriteStream(target, { flags: "wx" });
      remaining = size;
      if (size === 0) await closeOut();
    }
  }
  if (remaining > 0) throw new UnpackError("Package is cut short.");
  await closeOut();
  return files;
}
