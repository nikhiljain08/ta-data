import { SaxesParser } from "saxes";
import { StreamDecoder } from "./decode";
import { ENTITY_SPECS, type ChildSpec, type EntityName, type EntitySpec, type FieldSpec } from "./entities";
import { TallyAppError, TallyParseError, appErrorKind } from "./errors";
import { FieldError, parseAmount, parseBool, parseDate, parseInteger, parseRate } from "./values";

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
/** Matches supabase/contract/entities.schema.json, except that unknown scalars are null (see omitNulls). */
export type EntityRecord = { [k: string]: Json };

export interface SkipInfo {
  readonly entity: EntityName;
  /** "record": the record was dropped. "child": one child entry was dropped, the record was kept. */
  readonly scope: "record" | "child";
  readonly reason: string;
  /** 1-based position of the object element in the stream. */
  readonly index: number;
  /** Natural key when it could be read, else null. */
  readonly key: string | null;
}

export interface ParseOptions {
  /** Called for every record (or child entry) that is dropped. Nothing is dropped silently. */
  onSkip?: (s: SkipInfo) => void;
  /** Called once at the end of a clean parse with the number of invalid XML characters removed. */
  onSanitized?: (count: number) => void;
}

/** The cloud rejects a batch if one child array has more rows than this. */
export const MAX_CHILDREN = 1000;

/** Nulls mean "unknown" inside the agent; the cloud schema wants the property absent. Child arrays stay (an empty one clears children). */
export function omitNulls<T extends Json>(v: T): T {
  if (Array.isArray(v)) return v.map((x) => (x !== null && typeof x === "object" ? omitNulls(x) : x)) as unknown as T;
  if (v !== null && typeof v === "object") {
    const out: { [k: string]: Json } = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === null) continue;
      out[k] = x !== null && typeof x === "object" ? omitNulls(x) : x;
    }
    return out as T;
  }
  return v;
}

interface XNode {
  readonly name: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly kids: XNode[];
  text: string;
}

/**
 * Tally sometimes emits character references to characters XML 1.0 forbids
 * (for example &#4;), and raw control bytes. v1 parsed with lxml recover=True;
 * here they are removed. Partial references at a chunk end are carried over.
 */
class XmlSanitizer {
  private carry = "";
  count = 0;
  private static readonly RAW = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
  private static readonly REF = /&#(?:[xX]([0-9a-fA-F]{1,10})|([0-9]{1,12}));/g;
  private static readonly PARTIAL = /&(?:#(?:[xX][0-9a-fA-F]{0,10}|[0-9]{0,12}))?$/;

  private static bad(c: number): boolean {
    return c > 0x10ffff || (c >= 0xd800 && c <= 0xdfff) || c === 0xfffe || c === 0xffff || (c < 0x20 && c !== 9 && c !== 10 && c !== 13);
  }

  push(s: string): string {
    let t = this.carry + s;
    this.carry = "";
    const m = XmlSanitizer.PARTIAL.exec(t);
    if (m) {
      this.carry = m[0];
      t = t.slice(0, m.index);
    }
    return this.clean(t);
  }

  end(): string {
    const t = this.carry;
    this.carry = "";
    return this.clean(t);
  }

  private clean(t: string): string {
    return t
      .replace(XmlSanitizer.REF, (all, hex: string | undefined, dec: string | undefined) => {
        const c = hex !== undefined ? parseInt(hex, 16) : parseInt(dec as string, 10);
        if (!XmlSanitizer.bad(c)) return all;
        this.count += 1;
        return "";
      })
      .replace(XmlSanitizer.RAW, () => {
        this.count += 1;
        return "";
      });
  }
}

function find(node: XNode, path: string): XNode[] {
  let level = [node];
  for (const seg of path.split("/")) {
    const next: XNode[] = [];
    for (const n of level) for (const k of n.kids) if (k.name === seg) next.push(k);
    level = next;
    if (level.length === 0) break;
  }
  return level;
}

function scalarText(node: XNode, paths: readonly string[]): string | null {
  for (const p of paths) {
    if (p === "NAME") {
      const a = node.attrs.NAME?.trim();
      if (a) return a;
    }
    for (const n of find(node, p)) {
      const t = n.text.trim();
      if (t !== "") return t;
    }
    if (!p.includes("/")) {
      const a = node.attrs[p]?.trim();
      if (a) return a;
    }
  }
  return null;
}

function readField(node: XNode, f: FieldSpec): Json {
  if (f.kind === "list") {
    for (const p of f.paths) {
      const items = find(node, p).map((n) => n.text.trim()).filter((t) => t !== "");
      if (items.length > 0) return items;
    }
    return null;
  }
  const t = scalarText(node, f.paths);
  if (t === null) return null;
  try {
    switch (f.kind) {
      case "bool": return parseBool(t);
      case "amount": return parseAmount(t);
      case "rate": return parseRate(t);
      case "int": return parseInteger(t);
      case "date": return parseDate(t);
      default: return t;
    }
  } catch (e) {
    if (e instanceof FieldError) throw new FieldError(`${f.out}: ${e.message}`);
    throw e;
  }
}

type Emit = (s: Omit<SkipInfo, "entity" | "index">) => void;

function readChildren(node: XNode, c: ChildSpec, emit: Emit): EntityRecord[] {
  const out: EntityRecord[] = [];
  for (const p of c.paths) {
    for (const child of find(node, p)) {
      const rec: EntityRecord = {};
      for (const f of c.fields) rec[f.out] = readField(child, f);
      if (c.required !== null && rec[c.required] === null) {
        emit({ scope: "child", reason: `${c.key} entry without ${c.required}`, key: null });
        continue;
      }
      if (c.required === null && Object.values(rec).every((v) => v === null)) continue;
      out.push(rec);
    }
  }
  if (out.length > MAX_CHILDREN) throw new FieldError(`${c.key} has ${out.length} entries, more than ${MAX_CHILDREN} allowed`);
  return out;
}

function buildRecord(spec: EntitySpec, node: XNode, emit: Emit, keyOut: { key: string | null }): EntityRecord | null {
  const rec: EntityRecord = {};
  for (const f of spec.fields) if (spec.key.includes(f.out)) rec[f.out] = readField(node, f);
  const keyParts = spec.key.map((k) => rec[k]);
  keyOut.key = keyParts.every((p) => typeof p === "string") ? keyParts.join("/") : null;
  const missing = spec.key.filter((k) => rec[k] === null);
  if (missing.length > 0) {
    emit({ scope: "record", reason: `missing natural key: ${missing.join(", ")}`, key: null });
    return null;
  }
  for (const f of spec.fields) if (!(f.out in rec)) rec[f.out] = readField(node, f);
  for (const c of spec.children) rec[c.key] = readChildren(node, c, (s) => emit({ ...s, key: keyOut.key }));
  return Object.fromEntries([...spec.fields.map((f) => f.out), ...spec.children.map((c) => c.key)].map((k) => [k, rec[k] as Json]));
}

const WATCHED = new Set(["LINEERROR", "STATUS", "ERRDESC"]);

/**
 * Streams records out of an export, one at a time, from chunks as they arrive.
 * Bytes are decoded incrementally (UTF-8, or cp1252 for the whole stream when
 * the first chunk is not valid UTF-8), sanitised, and pushed through saxes; only
 * the element tree of the record being read is held in memory. A record is
 * yielded only once its closing tag has been seen, so a truncated stream throws
 * (TallyParseError) after the last complete record and never yields a partial one.
 * A LINEERROR, or a header STATUS of 1 (v1 rule), throws TallyAppError.
 */
export async function* parseEntity(
  entity: EntityName,
  chunks: AsyncIterable<Uint8Array>,
  opts: ParseOptions = {},
): AsyncGenerator<EntityRecord> {
  const spec = Object.hasOwn(ENTITY_SPECS, entity) ? ENTITY_SPECS[entity] : undefined;
  if (spec === undefined) throw new TallyParseError(`unknown entity: ${String(entity)}`);
  const decoder = new StreamDecoder();
  const clean = new XmlSanitizer();
  const sax = new SaxesParser({ xmlns: false });
  const ready: EntityRecord[] = [];
  let failure: Error | null = null;
  let sawBytes = false;
  let index = 0;
  const stack: XNode[] = [];
  const path: string[] = [];
  let loose: { name: string; text: string } | null = null;
  let status = "";
  let errdesc = "";
  let status1Pending = false;
  let sawData = false;

  const appError = (msg: string): TallyAppError => new TallyAppError(`Tally application error: ${msg || "(no description)"}`, msg, appErrorKind(msg));
  const fail = (e: Error): void => {
    failure ??= e;
  };

  let lastPushed: EntityRecord | null = null;
  sax.on("error", (e) => {
    // saxes fires closetag before it reports a mismatched close tag: do not release that record
    if (lastPushed !== null && ready[ready.length - 1] === lastPushed) ready.pop();
    fail(new TallyParseError(`malformed XML: ${e.message}`));
  });
  sax.on("opentag", (tag) => {
    lastPushed = null;
    path.push(tag.name);
    if (failure) return;
    if (stack.length > 0) {
      const n: XNode = { name: tag.name, attrs: tag.attributes as Record<string, string>, kids: [], text: "" };
      (stack[stack.length - 1] as XNode).kids.push(n);
      stack.push(n);
      return;
    }
    if (tag.name === spec.tag) {
      index += 1;
      stack.push({ name: tag.name, attrs: tag.attributes as Record<string, string>, kids: [], text: "" });
    } else if (WATCHED.has(tag.name.toUpperCase())) {
      loose = { name: tag.name.toUpperCase(), text: "" };
    } else if (tag.name.toUpperCase() === "DATA") {
      sawData = true;
    }
  });
  const addText = (t: string): void => {
    if (failure) return;
    if (stack.length > 0) (stack[stack.length - 1] as XNode).text += t;
    else if (loose) loose.text += t;
  };
  sax.on("text", addText);
  sax.on("cdata", addText);
  sax.on("closetag", (tag) => {
    const name = tag.name;
    path.pop();
    if (failure) return;
    if (stack.length > 0) {
      const node = stack.pop() as XNode;
      if (node.name.toUpperCase() === "LINEERROR") {
        fail(appError(node.text.trim()));
        return;
      }
      if (stack.length === 0) {
        const keyOut: { key: string | null } = { key: null };
        const emit: Emit = (s) => opts.onSkip?.({ entity, index, ...s });
        try {
          const rec = buildRecord(spec, node, emit, keyOut);
          if (rec) {
            ready.push(rec);
            lastPushed = rec;
          }
        } catch (e) {
          if (!(e instanceof FieldError)) throw e;
          emit({ scope: "record", reason: e.message, key: keyOut.key });
        }
      }
      return;
    }
    const up = name.toUpperCase();
    if (loose && loose.name === up) {
      if (up === "LINEERROR") fail(appError(loose.text.trim()));
      else if (up === "STATUS" && path[path.length - 1] === "HEADER") status = loose.text.trim();
      else if (up === "ERRDESC") errdesc = loose.text.trim();
      loose = null;
    } else if (up === "HEADER" && status === "1") {
      // STATUS 1 is also what a good reply carries; without a description, judge it by whether DATA follows.
      if (errdesc !== "") fail(appError(errdesc));
      else status1Pending = true;
    }
  });

  const feed = (text: string): void => {
    if (text !== "" && !failure) sax.write(text);
  };

  for await (const chunk of chunks) {
    if (!(chunk instanceof Uint8Array)) throw new TallyParseError("chunk is not bytes");
    if (chunk.length > 0) sawBytes = true;
    feed(clean.push(decoder.push(chunk)));
    yield* ready.splice(0);
    if (failure) throw failure;
  }
  feed(clean.push(decoder.end()));
  feed(clean.end());
  if (!failure) {
    if (!sawBytes) fail(new TallyParseError("empty response: no data received"));
    else {
      sax.close();
      const f = failure as Error | null;
      if (f instanceof TallyParseError) failure = new TallyParseError(`truncated or incomplete response (${f.message})`);
      else if (f === null && status1Pending && !sawData) failure = appError("");
    }
  }
  yield* ready.splice(0);
  if (failure) {
    throw failure;
  }
  opts.onSanitized?.(clean.count);
}
