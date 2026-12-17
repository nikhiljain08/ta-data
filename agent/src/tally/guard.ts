import { SaxesParser } from "saxes";

/**
 * Rule 0 write block. Every string sent to Tally must pass assertExportOnly
 * on the exact final UTF-8 text, in the single send path.
 *
 * requests.ts (Tasks 2 and 4) MUST XML-escape every inserted value
 * (Tally-sourced strings such as company names and dates) so data can never
 * become markup; the guard is a second line of defence, not a sanitiser.
 *
 * The request value is configurable only here, via EXPORT_REQUEST_VALUE
 * (the Plan 0 trial may need to change it in this one place). It is still a
 * single allowed value.
 *
 * Design: structural allow-list on a strict parser, plus a raw-text second
 * layer. Fail closed: any doubt or internal error is a WriteBlockedError.
 */
export class WriteBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WriteBlockedError";
  }
}

export const EXPORT_REQUEST_VALUE = "Export";
const TAG = "TALLYREQUEST";
const MAX_BYTES = 1_000_000;
const HEADER_TYPES: readonly string[] = ["Data", "Collection", "Object"];

/** Task 4 must extend this list explicitly; unknown elements throw. SV* variables are matched by pattern. */
export const ALLOWED_ELEMENTS: readonly string[] = [
  "ENVELOPE", "HEADER", "VERSION", TAG, "TYPE", "ID", "BODY", "DESC",
  "STATICVARIABLES", "TDL", "TDLMESSAGE", "COLLECTION", "FETCH", "NATIVEMETHOD",
  "METHOD", "FILTER", "FILTERS", "COMPUTE", "BELONGSTO", "CHILDOF", "SORT",
  "SYSTEM", "PARENT", "FORMAT", "KEYWORDS", "EXPLODEFLAG",
];
export const ALLOWED_ATTRIBUTES: readonly string[] = ["NAME", "ISMODIFY", "ISINITIALIZE", "ISOPTION", "ISINTERNAL", "TYPE"];
const SV_NAME = /^SV[A-Z0-9]+$/;
const DENIED_ELEMENTS = ["IMPORTDATA", "REQUESTDATA", "TALLYMESSAGE", "FUNCTION", "EXECUTE"];
const DECLARATION = /^<\?xml version="1\.0"(?: encoding="utf-8")?\?>/i;
const EXACT_PAIR = `<${TAG}>${EXPORT_REQUEST_VALUE}</${TAG}>`;

function block(msg: string): never {
  throw new WriteBlockedError(msg);
}

function checkText(xml: unknown): asserts xml is string {
  if (typeof xml !== "string" || xml.length === 0) block("request is not non-empty text");
  if (Buffer.byteLength(xml, "utf8") > MAX_BYTES) block("request too large");
  if (!xml.startsWith("<")) block("text before the XML declaration or root");
  if (xml.startsWith("<?")) {
    if (!DECLARATION.test(xml)) block("XML declaration is not the allowed form");
  }
}

function secondLayer(xml: string): void {
  const mentions = xml.split(new RegExp(TAG, "i")).length - 1;
  const pairs = xml.split(EXACT_PAIR).length - 1;
  if (pairs !== 1 || mentions !== 2) block("request type tag is not exactly one allowed pair");
  if (/<\/?[A-Za-z0-9_:.-]*&/.test(xml)) block("entity inside a tag name");
}

function structural(xml: string): void {
  const parser = new SaxesParser({ xmlns: false });
  let failure: string | null = null;
  const stack: string[] = [];
  let roots = 0;
  let rootClosed = false;
  let reqCount = 0;
  let headerTypeCount = 0;
  let textBuf = "";

  parser.on("error", (e) => {
    failure ??= `malformed XML: ${e.message}`;
  });
  parser.on("doctype", () => {
    failure ??= "DOCTYPE not allowed";
  });
  parser.on("processinginstruction", () => {
    failure ??= "processing instruction not allowed";
  });
  parser.on("comment", () => {
    failure ??= "comment not allowed";
  });
  parser.on("cdata", () => {
    failure ??= "CDATA not allowed";
  });
  parser.on("xmldecl", (d) => {
    if (d.version !== "1.0" || d.standalone !== undefined || (d.encoding !== undefined && !/^utf-8$/i.test(d.encoding))) {
      failure ??= "XML declaration not allowed";
    }
  });
  parser.on("text", (t) => {
    textBuf += t;
  });
  parser.on("opentag", (tag) => {
    const name = tag.name;
    textBuf = "";
    const upper = name.toUpperCase();
    if (DENIED_ELEMENTS.includes(upper) || upper.startsWith("IMPORT")) block(`denied element ${name}`);
    if (!ALLOWED_ELEMENTS.includes(name) && !SV_NAME.test(name)) block(`element not allowed: ${name}`);
    for (const attr of Object.keys(tag.attributes)) {
      if (attr.toUpperCase() === "ACTION") block("ACTION attribute denied");
      if (!ALLOWED_ATTRIBUTES.includes(attr)) block(`attribute not allowed: ${attr} on ${name}`);
      if (attr === "TYPE" && name !== "SYSTEM") block("TYPE attribute only allowed on SYSTEM");
    }
    if (stack.length === 0) {
      roots += 1;
      if (roots > 1) block("more than one root");
      if (name !== "ENVELOPE") block("root is not ENVELOPE");
    }
    const parent = stack[stack.length - 1];
    if (name === TAG && parent !== "HEADER") block("request tag outside HEADER");
    if (name === TAG) reqCount += 1;
    if (name === "HEADER" && parent !== "ENVELOPE") block("HEADER not under ENVELOPE");
    stack.push(name);
  });
  parser.on("closetag", (tag) => {
    const name = tag.name;
    const parent = stack[stack.length - 2];
    if (name === TAG && textBuf !== EXPORT_REQUEST_VALUE) block("request value is not the allowed value");
    if (name === "TYPE" && parent === "HEADER") {
      headerTypeCount += 1;
      if (!HEADER_TYPES.includes(textBuf)) block("header TYPE not allowed");
    }
    textBuf = "";
    stack.pop();
    if (stack.length === 0) rootClosed = true;
  });

  parser.write(xml).close();
  if (failure) block(failure);
  if (!rootClosed || stack.length !== 0) block("document not closed");
  if (reqCount !== 1) block("exactly one request tag required");
  if (headerTypeCount !== 1) block("exactly one header TYPE required");
}

export function assertExportOnly(xml: string): void {
  try {
    checkText(xml);
    secondLayer(xml);
    structural(xml);
  } catch (e) {
    if (e instanceof WriteBlockedError) throw e;
    throw new WriteBlockedError(`guard failed closed: ${e instanceof Error ? e.message : "unknown"}`);
  }
}
