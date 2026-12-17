import { request } from "node:http";
import { decodeBody } from "./decode";
import { assertExportOnly } from "./guard";

/**
 * The only place in src/ that opens a network connection to Tally. Everything
 * sent goes through assertExportOnly first, on the exact final string, and the
 * guard's verdict is checked before any socket exists.
 */
export class TallyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
export class TallyUnreachable extends TallyError {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}
export class TallyTimeout extends TallyError {}
export class TallyEmptyResponse extends TallyError {}
export class TallyResponseTooLarge extends TallyError {}
export class TallyAppError extends TallyError {
  constructor(
    message: string,
    readonly lineError: string,
    readonly kind: "not_open" | "other" = "other",
  ) {
    super(message);
  }
}

// Substring list for "company not open"-style messages. v1 saw "Company not available" and
// "No active company open in Tally"; the rest are expected wordings. Verify in the Plan 0 trial.
const NOT_OPEN = [
  "no active company",
  "company not available",
  "company is not available",
  "not open",
  "not opened",
  "not loaded",
  "could not set 'svcurrentcompany'",
  "unable to find company",
  "company not found",
];

export function appErrorKind(message: string): "not_open" | "other" {
  const m = message.toLowerCase();
  return NOT_OPEN.some((s) => m.includes(s)) ? "not_open" : "other";
}

function unescapeXml(s: string): string {
  return s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (_m, e: string) => {
    switch (e) {
      case "lt": return "<";
      case "gt": return ">";
      case "amp": return "&";
      case "quot": return '"';
      case "apos": return "'";
      default: {
        const cp = e.startsWith("#x") ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "\ufffd";
      }
    }
  });
}

/** Mirrors v1 _check_tally_app_error (LINEERROR, STATUS 1 + ERRDESC), plus the "Unknown Request" reply. */
export function checkAppError(text: string): void {
  const line = /<lineerror\b[^>]*>([\s\S]*?)<\/lineerror\s*>/i.exec(text) ?? /<lineerror\b[^>]*\/>/i.exec(text);
  if (line) {
    const msg = unescapeXml((line[1] ?? "").trim());
    throw new TallyAppError(`Tally application error: ${msg || "(no description)"}`, msg, appErrorKind(msg));
  }
  if (/<status>\s*1\s*<\/status>/i.test(text.slice(0, 4096))) {
    const d = /<errdesc\b[^>]*>([\s\S]*?)<\/errdesc\s*>/i.exec(text);
    const msg = unescapeXml((d?.[1] ?? "").trim());
    throw new TallyAppError(`Tally application error: ${msg || "(no description)"}`, msg, appErrorKind(msg));
  }
  const resp = /^\s*<response>([\s\S]{0,300}?)<\/response>\s*$/i.exec(text);
  if (resp && /unknown request/i.test(resp[1] ?? "")) {
    const msg = unescapeXml((resp[1] ?? "").trim());
    throw new TallyAppError(`Tally application error: ${msg}`, msg, "other");
  }
}

export interface TallyClientOptions {
  host: string;
  port: number;
  timeoutMs: number;
  /** Default 256 MB. */
  maxResponseBytes?: number;
  /** Default false: only 127.0.0.1, localhost and ::1 are accepted. */
  allowRemoteHost?: boolean;
}

const LOOPBACK = ["127.0.0.1", "localhost", "::1"];
// A bare hostname or IPv4 address; never a URL, path, port, credentials or whitespace.
const HOSTNAME = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;

export class TallyClient {
  static readonly DEFAULT_MAX_RESPONSE_BYTES = 256 * 1024 * 1024;
  private readonly host: string;
  private readonly port: number;
  private readonly timeoutMs: number;
  private readonly maxBytes: number;

  constructor(o: TallyClientOptions) {
    const loop = LOOPBACK.includes(o.host);
    if (!loop && !(o.allowRemoteHost === true && HOSTNAME.test(o.host))) {
      throw new TypeError("TallyClient host must be 127.0.0.1, localhost or ::1 (a bare host, not a URL)");
    }
    if (!Number.isInteger(o.port) || o.port < 1 || o.port > 65535) throw new RangeError("TallyClient port out of range");
    if (!Number.isFinite(o.timeoutMs) || o.timeoutMs <= 0) throw new RangeError("TallyClient timeoutMs must be positive");
    const max = o.maxResponseBytes ?? TallyClient.DEFAULT_MAX_RESPONSE_BYTES;
    if (!Number.isFinite(max) || max <= 0) throw new RangeError("TallyClient maxResponseBytes must be positive");
    this.host = o.host;
    this.port = o.port;
    this.timeoutMs = o.timeoutMs;
    this.maxBytes = max;
  }

  async send(xml: string): Promise<string> {
    assertExportOnly(xml);
    const body = Buffer.from(xml, "utf8");
    const bytes = await this.post(body);
    const text = decodeBody(bytes);
    if (text.trim() === "") throw new TallyEmptyResponse("Tally returned an empty response");
    checkAppError(text);
    return text;
  }

  private post(body: Buffer): Promise<Uint8Array> {
    return new Promise<Uint8Array>((resolve, reject) => {
      let settled = false;
      const chunks: Buffer[] = [];
      let size = 0;
      const finish = (fn: () => void): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn();
      };
      const req = request({
        host: this.host,
        port: this.port,
        method: "POST",
        path: "/",
        agent: false,
        headers: {
          "Content-Type": "text/xml;charset=utf-8",
          "Content-Length": body.length,
          Connection: "close",
        },
      });
      const timer = setTimeout(() => {
        finish(() => reject(new TallyTimeout(`Tally request timed out after ${this.timeoutMs} ms`)));
        req.destroy();
      }, this.timeoutMs);
      const fail = (e: Error): void => finish(() => reject(new TallyUnreachable(`Tally unreachable: ${e.message}`)));
      req.on("error", fail);
      req.on("response", (res) => {
        res.on("error", fail);
        res.on("aborted", () => fail(new Error("connection closed before the response finished")));
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > this.maxBytes) {
            finish(() => reject(new TallyResponseTooLarge(`Tally response exceeds ${this.maxBytes} bytes`)));
            req.destroy();
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          if (res.statusCode !== 200) {
            finish(() => reject(new TallyUnreachable(`Tally returned HTTP ${res.statusCode ?? 0}`, res.statusCode ?? 0)));
            return;
          }
          finish(() => resolve(Buffer.concat(chunks)));
        });
      });
      req.end(body);
    });
  }
}
