import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { createServer as createNetServer } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  TallyAppError,
  TallyClient,
  TallyEmptyResponse,
  TallyError,
  TallyResponseTooLarge,
  TallyTimeout,
  TallyUnreachable,
} from "../src/tally/client";
import { WriteBlockedError } from "../src/tally/guard";

const GOOD =
  '<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Data</TYPE><ID>X</ID></HEADER></ENVELOPE>';
const REQ = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Data</TYPE><ID>Day Book</ID></HEADER><BODY><DESC/></BODY></ENVELOPE>`;
void GOOD;

interface Seen {
  connections: number;
  requests: { method: string; url: string; headers: IncomingHttpHeaders; body: Buffer }[];
}
type Handler = (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => void;

const servers: Server[] = [];
async function fake(handler: Handler): Promise<{ port: number; seen: Seen; server: Server }> {
  const seen: Seen = { connections: 0, requests: [] };
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => {
      seen.requests.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body: Buffer.concat(parts) });
      handler(req, res);
    });
  });
  server.on("connection", () => (seen.connections += 1));
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  if (addr === null || typeof addr === "string") throw new Error("no port");
  return { port: addr.port, seen, server };
}
const reply = (body: Uint8Array | string, status = 200): Handler => (_req, res) => {
  res.writeHead(status, { "Content-Type": "text/xml" });
  res.end(typeof body === "string" ? Buffer.from(body, "utf8") : Buffer.from(body));
};
const client = (port: number, timeoutMs = 2000) => new TallyClient({ host: "127.0.0.1", port, timeoutMs });

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => { s.closeAllConnections(); s.close(() => r()); })));
});

describe("TallyClient.send happy path and wire format", () => {
  it("returns the response text", async () => {
    const f = await fake(reply("<ENVELOPE><BODY>ok</BODY></ENVELOPE>"));
    expect(await client(f.port).send(REQ)).toBe("<ENVELOPE><BODY>ok</BODY></ENVELOPE>");
  });
  it("POST / with the exact headers and UTF-8 body bytes, Connection: close", async () => {
    const f = await fake(reply("<A/>"));
    const xml = REQ.replace("Day Book", "Day Book");
    await client(f.port).send(xml);
    const r = f.seen.requests[0]!;
    expect(r.method).toBe("POST");
    expect(r.url).toBe("/");
    expect(r.headers["content-type"]).toBe("text/xml;charset=utf-8");
    expect(r.headers.connection).toBe("close");
    expect(r.headers["content-length"]).toBe(String(Buffer.byteLength(xml, "utf8")));
    expect(r.body.toString("utf8")).toBe(xml);
  });
  it("sends non-ASCII as UTF-8 bytes whose length matches Content-Length", async () => {
    const f = await fake(reply("<A/>"));
    const xml = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Data</TYPE><ID>X</ID></HEADER><BODY><DESC><STATICVARIABLES><SVCURRENTCOMPANY>A &amp; B</SVCURRENTCOMPANY></STATICVARIABLES></DESC></BODY></ENVELOPE>`;
    await client(f.port).send(xml);
    expect(f.seen.requests[0]!.body.equals(Buffer.from(xml, "utf8"))).toBe(true);
  });
  it("opens a new connection per request (no keep-alive reuse)", async () => {
    const f = await fake(reply("<A/>"));
    const c = client(f.port);
    await c.send(REQ);
    await c.send(REQ);
    await c.send(REQ);
    expect(f.seen.connections).toBe(3);
  });
  it("the same client can be reused after errors", async () => {
    let n = 0;
    const f = await fake((q, s) => (n++ === 0 ? reply("", 200)(q, s) : reply("<A/>")(q, s)));
    const c = client(f.port);
    await expect(c.send(REQ)).rejects.toBeInstanceOf(TallyEmptyResponse);
    expect(await c.send(REQ)).toBe("<A/>");
  });
});

describe("response decoding", () => {
  it("cp1252 body (Product®) decodes correctly", async () => {
    const f = await fake(reply(Buffer.concat([Buffer.from("<A>Product"), Buffer.from([0xae]), Buffer.from("</A>")])));
    expect(await client(f.port).send(REQ)).toBe("<A>Product®</A>");
  });
  it("UTF-8 body with BOM is stripped", async () => {
    const f = await fake(reply(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("<A>₹</A>")])));
    expect(await client(f.port).send(REQ)).toBe("<A>₹</A>");
  });
});

describe("failure classes", () => {
  it("empty body -> TallyEmptyResponse", async () => {
    const f = await fake(reply(""));
    await expect(client(f.port).send(REQ)).rejects.toBeInstanceOf(TallyEmptyResponse);
  });
  it.each(["   ", "\r\n\t ", "\ufeff"])("whitespace/BOM-only body %j -> TallyEmptyResponse", async (body) => {
    const f = await fake(reply(body));
    await expect(client(f.port).send(REQ)).rejects.toBeInstanceOf(TallyEmptyResponse);
  });
  it("slow response -> TallyTimeout (whole request) and the socket is destroyed", async () => {
    let closed = false;
    const f = await fake((req) => {
      req.socket.on("close", () => (closed = true));
    });
    const t0 = Date.now();
    await expect(client(f.port, 150).send(REQ)).rejects.toBeInstanceOf(TallyTimeout);
    expect(Date.now() - t0).toBeLessThan(1500);
    await new Promise((r) => setTimeout(r, 100));
    expect(closed).toBe(true);
  });
  it("a trickling response cannot outlive the timeout (timer covers the whole request)", async () => {
    const f = await fake((_req, res) => {
      res.writeHead(200);
      const iv = setInterval(() => res.write("<A/>"), 30);
      res.on("close", () => clearInterval(iv));
    });
    const t0 = Date.now();
    await expect(client(f.port, 200).send(REQ)).rejects.toBeInstanceOf(TallyTimeout);
    expect(Date.now() - t0).toBeLessThan(1500);
  });
  it("timeout error is a TallyError and carries a message", async () => {
    const f = await fake(() => undefined);
    const e = await client(f.port, 80).send(REQ).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(TallyError);
    expect((e as Error).message).toMatch(/timed out/i);
  });
  it("connection refused -> TallyUnreachable", async () => {
    const s = createNetServer();
    await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
    const port = (s.address() as { port: number }).port;
    await new Promise<void>((r) => s.close(() => r()));
    await expect(client(port).send(REQ)).rejects.toBeInstanceOf(TallyUnreachable);
  });
  it("server that resets the connection mid-response -> TallyUnreachable", async () => {
    const f = await fake((_req, res) => {
      res.writeHead(200, { "Content-Length": "1000" });
      res.write("<A>");
      setTimeout(() => res.destroy(), 20);
    });
    await expect(client(f.port).send(REQ)).rejects.toBeInstanceOf(TallyUnreachable);
  });
  it.each([500, 404, 503, 302])("HTTP %i -> TallyUnreachable carrying the status", async (status) => {
    const f = await fake(reply("<A>x</A>", status));
    const e = await client(f.port).send(REQ).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(TallyUnreachable);
    expect((e as TallyUnreachable).status).toBe(status);
  });
  it("<LINEERROR> -> TallyAppError with the text", async () => {
    const f = await fake(reply("<ENVELOPE><BODY><DATA><LINEERROR>bad</LINEERROR></DATA></BODY></ENVELOPE>"));
    const e = await client(f.port).send(REQ).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(TallyAppError);
    expect((e as TallyAppError).lineError).toBe("bad");
    expect((e as TallyAppError).message).toContain("bad");
    expect((e as TallyAppError).kind).toBe("other");
  });
  it("LINEERROR deep in a large body is still found", async () => {
    const filler = "<X>y</X>".repeat(100_000);
    const f = await fake(reply(`<ENVELOPE>${filler}<LINEERROR>late</LINEERROR></ENVELOPE>`));
    await expect(client(f.port).send(REQ)).rejects.toBeInstanceOf(TallyAppError);
  });
  it("LINEERROR matching is case-insensitive and tolerates attributes and entities", async () => {
    const f = await fake(reply('<E><lineerror x="1">a &amp; b &lt;c&gt;</lineerror></E>'));
    const e = (await client(f.port).send(REQ).catch((x: unknown) => x)) as TallyAppError;
    expect(e).toBeInstanceOf(TallyAppError);
    expect(e.lineError).toBe("a & b <c>");
  });
  it("<STATUS>1</STATUS> with ERRDESC (v1 rule) -> TallyAppError with the description", async () => {
    const f = await fake(reply("<ENVELOPE><HEADER><STATUS>1</STATUS><ERRDESC>Company not available</ERRDESC></HEADER></ENVELOPE>"));
    const e = (await client(f.port).send(REQ).catch((x: unknown) => x)) as TallyAppError;
    expect(e).toBeInstanceOf(TallyAppError);
    expect(e.lineError).toBe("Company not available");
    expect(e.kind).toBe("not_open");
  });
  it("<STATUS>1</STATUS> with a DATA body and no description is success (real TallyPrime 7 reply)", async () => {
    const f = await fake(reply("<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC><CMPINFO><GROUP>0</GROUP></CMPINFO></DESC><DATA><COLLECTION><GROUP NAME=\"A\"/></COLLECTION></DATA></BODY></ENVELOPE>"));
    await expect(client(f.port).send(REQ)).resolves.toContain("COLLECTION");
  });
  it("<STATUS>1</STATUS> with no data and no description still errors", async () => {
    const f = await fake(reply("<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER></ENVELOPE>"));
    const e = (await client(f.port).send(REQ).catch((x: unknown) => x)) as TallyAppError;
    expect(e).toBeInstanceOf(TallyAppError);
    expect(e.lineError).toBe("");
    expect(e.message.length).toBeGreaterThan(0);
  });
  it("<STATUS>0</STATUS> is not an error", async () => {
    const f = await fake(reply("<ENVELOPE><HEADER><STATUS>0</STATUS></HEADER><BODY><DATA><COLLECTION/></DATA></BODY></ENVELOPE>"));
    await expect(client(f.port).send(REQ)).resolves.toContain("COLLECTION");
  });
  it("an escaped LINEERROR inside data is not treated as an error", async () => {
    const f = await fake(reply("<E><NARRATION>&lt;LINEERROR&gt;x&lt;/LINEERROR&gt;</NARRATION></E>"));
    await expect(client(f.port).send(REQ)).resolves.toContain("NARRATION");
  });
  it.each([
    ["No active company open in Tally", "not_open"],
    ["Company not available", "not_open"],
    ["Could not set 'SVCurrentCompany' to 'Foo'", "not_open"],
    ["Company is not loaded", "not_open"],
    ["Voucher totals do not match", "other"],
    ["", "other"],
  ])("kind for %j is %s", async (msg, kind) => {
    const f = await fake(reply(`<E><LINEERROR>${msg}</LINEERROR></E>`));
    const e = (await client(f.port).send(REQ).catch((x: unknown) => x)) as TallyAppError;
    expect(e.kind).toBe(kind);
  });
  it("Unknown Request response is an app error", async () => {
    const f = await fake(reply("<RESPONSE>Unknown Request, cannot be processed</RESPONSE>"));
    await expect(client(f.port).send(REQ)).rejects.toBeInstanceOf(TallyAppError);
  });
});

describe("response size cap", () => {
  it("response over the cap -> TallyResponseTooLarge and the socket is destroyed", async () => {
    const f = await fake((_req, res) => {
      res.writeHead(200);
      res.write(Buffer.alloc(2000, 0x61));
      res.write(Buffer.alloc(2000, 0x61));
    });
    const c = new TallyClient({ host: "127.0.0.1", port: f.port, timeoutMs: 2000, maxResponseBytes: 3000 });
    await expect(c.send(REQ)).rejects.toBeInstanceOf(TallyResponseTooLarge);
  });
  it("response exactly at the cap is accepted", async () => {
    const body = "<A>" + "a".repeat(2993) + "</A>";
    const f = await fake(reply(body));
    const c = new TallyClient({ host: "127.0.0.1", port: f.port, timeoutMs: 2000, maxResponseBytes: 3000 });
    expect((await c.send(REQ)).length).toBe(3000);
  });
  it("default cap is 256 MB", () => {
    expect(TallyClient.DEFAULT_MAX_RESPONSE_BYTES).toBe(256 * 1024 * 1024);
  });
});

describe("Rule 0: guard first, no connection", () => {
  const imports = [
    REQ.replace("<TALLYREQUEST>Export</TALLYREQUEST>", "<TALLYREQUEST>Import</TALLYREQUEST>"),
    REQ.replace("Export", "Import Data"),
    "<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA/></BODY></ENVELOPE>",
    "",
    "not xml",
    REQ + " ",
    " " + REQ,
  ];
  it.each(imports.map((x, i) => [i, x] as const))("blocked case %i: WriteBlockedError and zero connections", async (_i, xml) => {
    const f = await fake(reply("<A/>"));
    await expect(client(f.port).send(xml)).rejects.toBeInstanceOf(WriteBlockedError);
    await new Promise((r) => setTimeout(r, 30));
    expect(f.seen.connections).toBe(0);
  });
  it("non-string input is blocked, not coerced", async () => {
    const f = await fake(reply("<A/>"));
    await expect(client(f.port).send(undefined as unknown as string)).rejects.toBeInstanceOf(WriteBlockedError);
    await expect(client(f.port).send({ toString: () => REQ } as unknown as string)).rejects.toBeInstanceOf(WriteBlockedError);
    expect(f.seen.connections).toBe(0);
  });
  it("the guard runs on the exact final string, before any timeout is armed", async () => {
    const f = await fake(reply("<A/>"));
    const t0 = Date.now();
    await expect(client(f.port, 10_000).send(imports[0]!)).rejects.toBeInstanceOf(WriteBlockedError);
    expect(Date.now() - t0).toBeLessThan(500);
  });
  it("oversize request is blocked by the guard (1 MB bound), zero connections", async () => {
    const f = await fake(reply("<A/>"));
    const big = REQ.replace("<DESC/>", `<DESC><STATICVARIABLES><SVCURRENTCOMPANY>${"a".repeat(1_100_000)}</SVCURRENTCOMPANY></STATICVARIABLES></DESC>`);
    await expect(client(f.port).send(big)).rejects.toBeInstanceOf(WriteBlockedError);
    expect(f.seen.connections).toBe(0);
  });
});

describe("constructor validation", () => {
  const mk = (o: Partial<ConstructorParameters<typeof TallyClient>[0]>) => () => new TallyClient({ host: "127.0.0.1", port: 9000, timeoutMs: 1000, ...o });
  it("accepts loopback hosts", () => {
    for (const host of ["127.0.0.1", "localhost", "::1"]) expect(mk({ host })).not.toThrow();
  });
  it.each(["http://127.0.0.1", "127.0.0.1:9000", "127.0.0.1/", "evil.example.com", "192.168.1.5", "", "a b", "127.0.0.1\r\nX: y", "user@127.0.0.1"])(
    "rejects host %j",
    (host) => expect(mk({ host })).toThrow(),
  );
  it("remote host only with explicit allowRemoteHost, and still not a URL", () => {
    expect(mk({ host: "192.168.1.5", allowRemoteHost: true })).not.toThrow();
    expect(mk({ host: "tally-pc.lan", allowRemoteHost: true })).not.toThrow();
    expect(mk({ host: "http://tally-pc.lan", allowRemoteHost: true })).toThrow();
    expect(mk({ host: "a/b", allowRemoteHost: true })).toThrow();
  });
  it.each([0, -1, 65536, 1.5, Number.NaN, Infinity])("rejects port %s", (port) => expect(mk({ port })).toThrow());
  it.each([0, -5, Number.NaN, Infinity])("rejects timeout %s", (timeoutMs) => expect(mk({ timeoutMs })).toThrow());
  it("rejects a non-positive response cap", () => {
    expect(mk({ maxResponseBytes: 0 })).toThrow();
  });
});
