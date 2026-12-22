export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { agentCall, agentCallWith, proxyProof } from "@/lib/local/client";
import { csvChunks, CsvTooLarge, isListKind, runList } from "@/lib/local/list-route";
import { guard, json, scopeOf } from "@/lib/local/serve";
import { csvFileName } from "@/lib/csv";

export const GET = guard(async (req: NextRequest, ctx: { params: Promise<{ kind: string }> }) => {
  const { kind } = await ctx.params;
  if (!isListKind(kind)) return json({ error: "unknown list" }, 404);
  const { scope } = await scopeOf(req);
  const sp = req.nextUrl.searchParams;
  if (scope === null) return json({ error: "unknown company" }, 404);
  if (sp.get("format") !== "csv") return json(await runList(agentCall, kind, scope, sp));

  // The stream is read after this handler returns, when request headers are no longer readable; check the proof once now.
  const proof = await proxyProof();
  const it = csvChunks((name, body) => agentCallWith(proof, name, body), kind, scope, sp);
  // The first page is read before the headers go out, so a failure is a 502, not a broken download.
  let pending: IteratorResult<string> | null;
  try {
    pending = await it.next();
  } catch (e) {
    if (e instanceof CsvTooLarge) return json({ error: e.message }, 413);
    throw e;
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const n: IteratorResult<string> = pending ?? (await it.next());
        pending = null;
        if (n.done) c.close();
        else c.enqueue(enc.encode(n.value));
      } catch (e) {
        c.error(e);
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFileName(kind)}"`,
      "Cache-Control": "no-store",
    },
  });
});
