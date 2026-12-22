import { request } from "node:http";
import type { Tally } from "./types";

/** Nothing was sent: Tally is not listening. */
export class TallyOff extends Error {}
/** The request may have reached Tally: what happened is not known. */
export class TallyNoReply extends Error {}

function decode(b: Buffer): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  return new TextDecoder("utf-8").decode(b);
}

/** Loopback only. One request at a time, never retried. */
export function importClient(port = 9000, timeoutMs = 30_000): Tally {
  let queue: Promise<unknown> = Promise.resolve();
  const send = (xml: string) =>
    new Promise<string>((resolve, reject) => {
      const body = Buffer.from(xml, "utf8");
      const req = request({ host: "127.0.0.1", port, method: "POST", path: "/", agent: false,
        headers: { "Content-Type": "text/xml;charset=utf-8", "Content-Length": body.length, Connection: "close" } });
      const timer = setTimeout(() => req.destroy(new TallyNoReply("Tally did not reply in time")), timeoutMs);
      const fail = (e: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        reject(e.code === "ECONNREFUSED" ? new TallyOff("Tally is not open") : new TallyNoReply("Tally did not reply"));
      };
      req.on("error", fail);
      req.on("response", (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("error", fail);
        res.on("end", () => {
          clearTimeout(timer);
          if (!res.complete) return reject(new TallyNoReply("Tally's reply was cut off"));
          resolve(decode(Buffer.concat(chunks)));
        });
      });
      req.end(body);
    });
  return {
    post(xml) {
      const next = queue.then(() => send(xml));
      queue = next.catch(() => undefined);
      return next;
    },
  };
}
