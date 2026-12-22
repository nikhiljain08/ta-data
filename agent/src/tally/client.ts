import { request } from "node:http";
import { decodeBody } from "./decode";
import {
  TallyAppError,
  TallyEmptyResponse,
  TallyResponseTooLarge,
  TallyTimeout,
  TallyUnreachable,
  appErrorKind,
} from "./errors";
import { assertExportOnly, WriteBlockedError } from "./guard";

export { TallyAppError, TallyEmptyResponse, TallyError, TallyParseError, TallyResponseTooLarge, TallyTimeout, TallyUnreachable, appErrorKind } from "./errors";

/**
 * The only place in src/ that opens a network connection to Tally. Everything
 * sent goes through assertExportOnly first, on the exact final string, and the
 * guard's verdict is checked before any socket exists.
 */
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
    // Real TallyPrime 7 replies STATUS 1 on success too, so it only means an error with a description or without any data.
    if (msg !== "" || !/<data\b/i.test(text)) {
      throw new TallyAppError(`Tally application error: ${msg || "(no description)"}`, msg, appErrorKind(msg));
    }
  }
  const resp = /^\s*<response>([\s\S]{0,300}?)<\/response>\s*$/i.exec(text);
  if (resp && /unknown request/i.test(resp[1] ?? "")) {
    const msg = unescapeXml((resp[1] ?? "").trim());
    throw new TallyAppError(`Tally application error: ${msg}`, msg, "other");
  }
}

/** One line per request for the activity log. No record data and no names of ledgers, items or companies. */
export interface RequestInfo {
  /** The request's own ID, e.g. TSLedgers or Group Summary. */
  id: string;
  /** What narrows it: the AlterID slice, the dates, or "ids only". */
  detail: string;
  ms: number;
  outcome: "ok" | "timeout" | "unreachable" | "app-error" | "empty" | "too-large" | "blocked" | "error";
  bytesOut: number;
  bytesIn: number;
}

function describeRequest(xml: string): { id: string; detail: string } {
  const id = /<ID(?: [^>]*)?>([^<]{0,100})<\/ID>/.exec(xml)?.[1] ?? "?";
  const parts: string[] = [];
  const alter = /\$AlterID >= (\d+) And \$AlterID (?:<|&lt;)= (\d+)/.exec(xml);
  if (alter) parts.push(`alter ${alter[1]}-${alter[2]}`);
  else if (/<FETCH>AlterID<\/FETCH>/.test(xml)) parts.push("ids only");
  if (/<FETCH>GUID, AlterID, Date<\/FETCH>/.test(xml)) parts.push("list only");
  const from = /<SVFROMDATE>(\d{8})</.exec(xml)?.[1];
  const to = /<SVTODATE>(\d{8})</.exec(xml)?.[1];
  if (from !== undefined && to !== undefined) parts.push(`${from}-${to}`);
  const g = /<GROUPNAME>([^<]{0,60})</.exec(xml)?.[1];
  if (g !== undefined) parts.push(`group ${g}`);
  return { id, detail: parts.join(", ") };
}

export interface TallyClientOptions {
  host: string;
  port: number;
  timeoutMs: number;
  /** Default 256 MB. */
  maxResponseBytes?: number;
  /** Default false: only 127.0.0.1, localhost and ::1 are accepted. */
  allowRemoteHost?: boolean;
  /** Called once per request, after it ended, whatever the outcome. Must not throw. */
  onRequest?: (info: RequestInfo) => void;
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
  private readonly onRequest: ((info: RequestInfo) => void) | undefined;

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
    this.onRequest = o.onRequest;
  }

  async send(xml: string): Promise<string> {
    const t0 = Date.now();
    const info: RequestInfo = { ...describeRequest(typeof xml === "string" ? xml : ""), ms: 0, outcome: "ok", bytesOut: 0, bytesIn: 0 };
    try {
      assertExportOnly(xml);
      const body = Buffer.from(xml, "utf8");
      info.bytesOut = body.length;
      const bytes = await this.post(body);
      info.bytesIn = bytes.length;
      const text = decodeBody(bytes);
      if (text.trim() === "") throw new TallyEmptyResponse("Tally returned an empty response");
      checkAppError(text);
      return text;
    } catch (e) {
      info.outcome =
        e instanceof TallyTimeout ? "timeout" : e instanceof TallyUnreachable ? "unreachable" : e instanceof TallyAppError ? "app-error"
        : e instanceof TallyEmptyResponse ? "empty" : e instanceof TallyResponseTooLarge ? "too-large" : e instanceof WriteBlockedError ? "blocked" : "error";
      throw e;
    } finally {
      info.ms = Date.now() - t0;
      try {
        this.onRequest?.(info);
      } catch {
        // A broken logger must never break a sync.
      }
    }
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
