/**
 * Response decoding. Tally declares UTF-8 but sometimes embeds raw Windows-1252
 * bytes (e.g. 0xAE for the registered sign). Policy: strict UTF-8 first, then
 * cp1252 for the whole body. The 0x80-0x9F block is mapped explicitly (no ICU
 * dependency). The five bytes cp1252 leaves undefined (0x81 0x8D 0x8F 0x90
 * 0x9D) decode to U+FFFD. A leading UTF-8 BOM is dropped in both paths.
 */

const CP1252_HIGH: readonly number[] = [
  0x20ac, 0xfffd, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0xfffd, 0x017d, 0xfffd,
  0xfffd, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0xfffd, 0x017e, 0x0178,
];

function cp1252Char(byte: number): string {
  if (byte >= 0x80 && byte <= 0x9f) return String.fromCharCode(CP1252_HIGH[byte - 0x80] ?? 0xfffd);
  return String.fromCharCode(byte);
}

const CHUNK = 8192;

function decodeCp1252(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const end = Math.min(i + CHUNK, bytes.length);
    const codes = new Array<number>(end - i);
    for (let j = i; j < end; j++) {
      const b = bytes[j] as number;
      codes[j - i] = b >= 0x80 && b <= 0x9f ? (CP1252_HIGH[b - 0x80] as number) : b;
    }
    parts.push(String.fromCharCode(...codes));
  }
  return parts.join("");
}

const STRICT = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function strictUtf8(bytes: Uint8Array): string | null {
  try {
    return STRICT.decode(bytes);
  } catch {
    return null;
  }
}

function stripBom(bytes: Uint8Array): Uint8Array {
  return bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
}

export function decodeBody(bytes: Uint8Array): string {
  const body = stripBom(bytes);
  return strictUtf8(body) ?? decodeCp1252(body);
}

/** Length of a valid UTF-8 sequence starting at i, or 0 if invalid / incomplete. */
function seqLen(b: Uint8Array, i: number): number {
  const c = b[i] as number;
  if (c < 0x80) return 1;
  const at = (k: number): number => (b[i + k] as number | undefined) ?? -1;
  const cont = (k: number): boolean => (at(k) & 0xc0) === 0x80;
  if (c >= 0xc2 && c <= 0xdf) return cont(1) ? 2 : 0;
  if (c >= 0xe0 && c <= 0xef) {
    if (!cont(1) || !cont(2)) return 0;
    if (c === 0xe0 && at(1) < 0xa0) return 0;
    if (c === 0xed && at(1) > 0x9f) return 0;
    return 3;
  }
  if (c >= 0xf0 && c <= 0xf4) {
    if (!cont(1) || !cont(2) || !cont(3)) return 0;
    if (c === 0xf0 && at(1) < 0x90) return 0;
    if (c === 0xf4 && at(1) > 0x8f) return 0;
    return 4;
  }
  return 0;
}

/** UTF-8 where every invalid byte becomes its cp1252 character. */
function decodeLenient(bytes: Uint8Array): string {
  const out: string[] = [];
  let run = 0;
  let i = 0;
  while (i < bytes.length) {
    const n = seqLen(bytes, i);
    if (n > 0) {
      i += n;
      continue;
    }
    if (i > run) out.push(new TextDecoder("utf-8").decode(bytes.subarray(run, i)));
    out.push(cp1252Char(bytes[i] as number));
    i += 1;
    run = i;
  }
  if (i > run) out.push(new TextDecoder("utf-8").decode(bytes.subarray(run, i)));
  return out.join("");
}

/** Bytes at the end of buf that form a not-yet-complete (but so far valid) UTF-8 sequence. */
function incompleteTail(buf: Uint8Array): number {
  for (let back = 1; back <= 3 && back <= buf.length; back++) {
    const c = buf[buf.length - back] as number;
    if ((c & 0xc0) === 0x80) continue;
    const need = c >= 0xf0 && c <= 0xf4 ? 4 : c >= 0xe0 && c <= 0xef ? 3 : c >= 0xc2 && c <= 0xdf ? 2 : 1;
    return need > back ? back : 0;
  }
  return 0;
}

export type DecoderMode = "undecided" | "utf8" | "cp1252";

/**
 * Incremental decoder for chunked bodies. Multi-byte characters split across
 * chunks are held back until complete. The mode is decided on the first chunk
 * that carries a complete character run: invalid UTF-8 there switches the whole
 * stream to cp1252. After that, a UTF-8 stream never switches (text is already
 * handed out); an invalid byte later is decoded as its cp1252 character, so a
 * stray 0xAE deep in a large export is not fatal.
 */
export class StreamDecoder {
  private pending: Uint8Array = new Uint8Array(0);
  private first = true;
  private done = false;
  private _mode: DecoderMode = "undecided";

  get mode(): DecoderMode {
    return this._mode;
  }

  push(chunk: Uint8Array): string {
    if (this.done) throw new Error("StreamDecoder: push after end");
    let buf = chunk;
    if (this.pending.length > 0) {
      buf = new Uint8Array(this.pending.length + chunk.length);
      buf.set(this.pending, 0);
      buf.set(chunk, this.pending.length);
      this.pending = new Uint8Array(0);
    }
    if (this.first) {
      // hold back until we can tell a BOM from other data
      if (buf.length < 3 && buf.length > 0 && buf[0] === 0xef && (buf.length < 2 || buf[1] === 0xbb)) {
        this.pending = buf;
        return "";
      }
      if (buf.length === 0) return "";
      buf = stripBom(buf);
      this.first = false;
    }
    if (this._mode === "cp1252") return decodeCp1252(buf);
    const hold = incompleteTail(buf);
    if (hold > 0) {
      this.pending = buf.slice(buf.length - hold);
      buf = buf.subarray(0, buf.length - hold);
    }
    if (buf.length === 0) return "";
    const text = strictUtf8(buf);
    if (this._mode === "undecided") {
      if (text === null) {
        this._mode = "cp1252";
        const all = hold > 0 ? new Uint8Array([...buf, ...this.pending]) : buf;
        this.pending = new Uint8Array(0);
        return decodeCp1252(all);
      }
      this._mode = "utf8";
    }
    return text ?? decodeLenient(buf);
  }

  end(): string {
    if (this.done) return "";
    this.done = true;
    const rest = this.pending;
    this.pending = new Uint8Array(0);
    if (rest.length === 0) return "";
    return this._mode === "cp1252" ? decodeCp1252(rest) : decodeLenient(rest);
  }
}
