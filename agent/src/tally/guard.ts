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
 * Design: a strict parse into a tree, then an exact shape check (fixed
 * parents, order, counts, attributes and text patterns for every element),
 * plus a raw-text second layer. Fail closed: any doubt or internal error is a
 * WriteBlockedError.
 *
 * TDL expression text (FILTER, FETCH, NATIVEMETHOD, SYSTEM) is an allow-list:
 * no `$$`, no `:`, no function-call syntax, only `$Field` references,
 * operators, literals and grouping. Widen only with a test.
 *
 * To allow a new element, attribute or static variable, add it to RULES with
 * a test; nothing is allowed by pattern.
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
const MAX_DEPTH = 12;
const HEADER_TYPES: readonly string[] = ["Data", "Collection", "Object"];

type Kid = readonly [name: string, min: number, max: number];
interface AttrRule {
  readonly required: boolean;
  readonly test: (v: string) => boolean;
}
interface Rule {
  readonly parents: readonly string[];
  readonly attrs?: Readonly<Record<string, AttrRule>>;
  /** Leaf elements: text validator (parent given for context). */
  readonly text?: (t: string, parent: string) => boolean;
  /** Container elements: allowed children with counts. */
  readonly kids?: readonly Kid[];
  readonly ordered?: boolean;
  readonly minTotal?: number;
}

const WRITE_FN =
  /\$\$\s*(?:call|exec|run|save|create|delete|import|write|post|alter|cancel|modify|set|new|update|remove|file|dos|http|url|print|mail|sysinfo)/i;
// No `:` and no `$$` at all: only plain `$Field` references, operators, literals and grouping.
const EXPR_CHARS = /^[A-Za-z0-9 .,$_()+\-*/<>=#"']{1,2000}$/;
const BARE_DOLLAR = /\$(?![A-Za-z_])|\$\$/;
const FUNCTION_CALL = /[A-Za-z0-9_]\(/;
const expr = (t: string): boolean =>
  EXPR_CHARS.test(t) && !BARE_DOLLAR.test(t) && !FUNCTION_CALL.test(t) && !WRITE_FN.test(t);
const eq = (v: string) => (t: string) => t === v;
const re = (r: RegExp) => (t: string) => r.test(t);
const oneOf = (...v: string[]) => (t: string) => v.includes(t);
const NAME_TS = /^TS[A-Za-z0-9 _]{0,62}$/;
// TODO(Plan 0 trial): real company names may use other characters; decide there.
export const COMPANY_NAME_PATTERN = /^[A-Za-z0-9 .,&'()/_-]{1,256}$/;
/** Task 4 may add object types one at a time, each with a test. */
export const COLLECTION_TYPES: readonly string[] = [
  "Company", "Group", "Ledger", "Unit", "StockGroup", "StockItem", "Godown",
  "VoucherType", "Voucher", "Currency", "CostCentre", "Employee",
];

const RULES: Readonly<Record<string, Rule>> = {
  ENVELOPE: { parents: [], kids: [["HEADER", 1, 1], ["BODY", 1, 1]], ordered: true },
  HEADER: {
    parents: ["ENVELOPE"],
    kids: [["VERSION", 1, 1], [TAG, 1, 1], ["TYPE", 1, 1], ["SUBTYPE", 0, 1], ["ID", 1, 1]],
    ordered: true,
  },
  VERSION: { parents: ["HEADER"], text: re(/^[0-9]{1,2}$/) },
  [TAG]: { parents: ["HEADER"], text: eq(EXPORT_REQUEST_VALUE) },
  TYPE: {
    parents: ["HEADER", "COLLECTION"],
    text: (t, parent) => (parent === "HEADER" ? HEADER_TYPES.includes(t) : COLLECTION_TYPES.includes(t)),
  },
  // SUBTYPE and the ID TYPE="Name" attribute exist only for a single-object export (TYPE Object, see crossChecks).
  SUBTYPE: { parents: ["HEADER"], text: (t) => COLLECTION_TYPES.includes(t) },
  ID: { parents: ["HEADER"], attrs: { TYPE: { required: false, test: eq("Name") } }, text: re(/^[A-Za-z0-9 _.,&'()/-]{1,256}$/) },
  BODY: { parents: ["ENVELOPE"], kids: [["DESC", 1, 1]] },
  DESC: { parents: ["BODY"], kids: [["STATICVARIABLES", 0, 1], ["TDL", 0, 1]], ordered: true },
  STATICVARIABLES: {
    parents: ["DESC"],
    kids: [["SVEXPORTFORMAT", 0, 1], ["SVCURRENTCOMPANY", 0, 1], ["SVFROMDATE", 0, 1], ["SVTODATE", 0, 1], ["EXPLODEFLAG", 0, 1], ["GROUPNAME", 0, 1]],
  },
  SVEXPORTFORMAT: { parents: ["STATICVARIABLES"], text: eq("$$SysName:XML") },
  SVCURRENTCOMPANY: { parents: ["STATICVARIABLES"], text: re(COMPANY_NAME_PATTERN) },
  SVFROMDATE: { parents: ["STATICVARIABLES"], text: re(/^[0-9]{8}$/) },
  SVTODATE: { parents: ["STATICVARIABLES"], text: re(/^[0-9]{8}$/) },
  // Show a report one row per ledger instead of per group. Display only; Plan 0 needs it for Tally's own balances.
  // Which group a Group Summary report is about. A name only; same character rule as a company name.
  GROUPNAME: { parents: ["STATICVARIABLES"], text: re(COMPANY_NAME_PATTERN) },
  EXPLODEFLAG: { parents: ["STATICVARIABLES"], text: eq("Yes") },
  TDL: { parents: ["DESC"], kids: [["TDLMESSAGE", 1, 1]] },
  TDLMESSAGE: { parents: ["TDL"], kids: [["COLLECTION", 0, 20], ["SYSTEM", 0, 20]], minTotal: 1 },
  COLLECTION: {
    parents: ["TDLMESSAGE"],
    attrs: {
      NAME: { required: true, test: re(NAME_TS) },
      ISMODIFY: { required: false, test: eq("No") },
      ISINITIALIZE: { required: false, test: oneOf("Yes", "No") },
      ISOPTION: { required: false, test: eq("No") },
      ISINTERNAL: { required: false, test: eq("No") },
    },
    kids: [["TYPE", 1, 1], ["FETCH", 0, 20], ["NATIVEMETHOD", 0, 20], ["FILTER", 0, 20]],
  },
  FETCH: { parents: ["COLLECTION"], text: expr },
  NATIVEMETHOD: { parents: ["COLLECTION"], text: expr },
  FILTER: { parents: ["COLLECTION"], text: expr },
  SYSTEM: {
    parents: ["TDLMESSAGE"],
    attrs: { TYPE: { required: true, test: eq("Formulae") }, NAME: { required: true, test: re(NAME_TS) } },
    text: expr,
  },
};

/** Task 4 must extend RULES explicitly; unknown elements throw. */
export const ALLOWED_ELEMENTS: readonly string[] = Object.keys(RULES);
export const PARENT_RULES: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  Object.entries(RULES).map(([k, r]) => [k, r.parents]),
);

const DENIED_ELEMENTS = ["IMPORTDATA", "REQUESTDATA", "TALLYMESSAGE", "FUNCTION", "EXECUTE"];
const DECLARATION = /^<\?xml version="1\.0"(?: encoding="[Uu][Tt][Ff]-8")?\?>/;
const BAD_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const EXACT_PAIR = `<${TAG}>${EXPORT_REQUEST_VALUE}</${TAG}>`;

interface Node {
  readonly name: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: Node[];
  readonly parent: Node | null;
  text: string;
}

function block(msg: string): never {
  throw new WriteBlockedError(msg);
}

function checkText(xml: unknown): asserts xml is string {
  if (typeof xml !== "string" || xml.length === 0) block("request is not non-empty text");
  if (Buffer.byteLength(xml, "utf8") > MAX_BYTES) block("request too large");
  if (BAD_CHARS.test(xml)) block("illegal character");
  let rest = xml;
  if (xml.startsWith("<?")) {
    const m = DECLARATION.exec(xml);
    if (!m) block("XML declaration is not the allowed form");
    rest = xml.slice(m[0].length);
  }
  if (!rest.startsWith("<ENVELOPE")) block("text before the root");
  if (!xml.endsWith("</ENVELOPE>")) block("text after the root");
}

function secondLayer(xml: string): void {
  const mentions = xml.split(new RegExp(TAG, "i")).length - 1;
  const pairs = xml.split(EXACT_PAIR).length - 1;
  if (pairs !== 1 || mentions !== 2) block("request type tag is not exactly one allowed pair");
  if (/<\/?[A-Za-z0-9_:.-]*&/.test(xml)) block("entity inside a tag name");
}

function parse(xml: string): Node {
  const parser = new SaxesParser({ xmlns: false });
  let failure: string | null = null;
  let root: Node | null = null;
  let cur: Node | null = null;
  let depth = 0;
  const fail = (m: string) => {
    failure ??= m;
  };

  parser.on("error", (e) => fail(`malformed XML: ${e.message}`));
  parser.on("doctype", () => fail("DOCTYPE not allowed"));
  parser.on("processinginstruction", () => fail("processing instruction not allowed"));
  parser.on("comment", () => fail("comment not allowed"));
  parser.on("cdata", () => fail("CDATA not allowed"));
  parser.on("xmldecl", (d) => {
    if (d.version !== "1.0" || d.standalone !== undefined || (d.encoding !== undefined && !/^utf-8$/i.test(d.encoding))) {
      fail("XML declaration not allowed");
    }
  });
  parser.on("text", (t) => {
    if (cur) cur.text += t;
    else if (t.length > 0) fail("text outside the root");
  });
  parser.on("opentag", (tag) => {
    const name = tag.name;
    const upper = name.toUpperCase();
    if (DENIED_ELEMENTS.includes(upper) || upper.startsWith("IMPORT")) block(`denied element ${name}`);
    const rule = Object.hasOwn(RULES, name) ? RULES[name] : undefined;
    if (!rule) block(`element not allowed: ${name}`);
    for (const a of Object.keys(tag.attributes)) {
      if (a.toUpperCase() === "ACTION") block("ACTION attribute denied");
    }
    depth += 1;
    if (depth > MAX_DEPTH) block("document too deep");
    if (cur === null) {
      if (root !== null) block("more than one root");
      if (name !== "ENVELOPE") block("root is not ENVELOPE");
    } else if (!rule.parents.includes(cur.name)) {
      block(`element ${name} not allowed under ${cur.name}`);
    }
    const node: Node = { name, attrs: { ...tag.attributes }, children: [], parent: cur, text: "" };
    if (cur) cur.children.push(node);
    else root = node;
    cur = node;
  });
  parser.on("closetag", () => {
    depth -= 1;
    cur = cur?.parent ?? null;
  });

  parser.write(xml).close();
  if (failure) block(failure);
  if (root === null || cur !== null) block("document not closed");
  return root;
}

function validate(node: Node): void {
  const rule = RULES[node.name];
  if (!rule) block(`element not allowed: ${node.name}`);
  const allowed = rule.attrs ?? {};
  for (const [a, v] of Object.entries(node.attrs)) {
    const r = Object.hasOwn(allowed, a) ? allowed[a] : undefined;
    if (!r) block(`attribute not allowed: ${a} on ${node.name}`);
    if (!r.test(v)) block(`attribute value not allowed: ${a} on ${node.name}`);
  }
  for (const [a, r] of Object.entries(allowed)) {
    if (r.required && !Object.hasOwn(node.attrs, a)) block(`attribute required: ${a} on ${node.name}`);
  }
  if (rule.text) {
    if (node.children.length > 0) block(`${node.name} must be text only`);
    if (!rule.text(node.text, node.parent?.name ?? "")) block(`${node.name} text not allowed`);
    return;
  }
  if (node.text !== "") block(`${node.name} must not contain text`);
  const kids = rule.kids ?? [];
  let last = -1;
  for (const c of node.children) {
    const i = kids.findIndex((k) => k[0] === c.name);
    if (i < 0) block(`element ${c.name} not allowed under ${node.name}`);
    if (rule.ordered && i < last) block(`element ${c.name} out of order in ${node.name}`);
    last = Math.max(last, i);
  }
  for (const [name, min, max] of kids) {
    const n = node.children.filter((c) => c.name === name).length;
    if (n < min || n > max) block(`${name} count ${n} not allowed in ${node.name}`);
  }
  if (node.children.length < (rule.minTotal ?? 0)) block(`${node.name} is empty`);
  node.children.forEach(validate);
}

function crossChecks(root: Node): void {
  const header = root.children[0];
  const type = header?.children.find((c) => c.name === "TYPE")?.text;
  const desc = root.children[1]?.children[0];
  if (desc?.children.some((c) => c.name === "TDL") && type !== "Collection") block("TDL only allowed with TYPE Collection");
  const id = header?.children.find((c) => c.name === "ID");
  const sub = header?.children.some((c) => c.name === "SUBTYPE") ?? false;
  if (type === "Object") {
    if (!sub) block("TYPE Object needs a SUBTYPE");
    if (id?.attrs["TYPE"] !== "Name") block("an object is asked for by name");
  } else {
    if (sub) block("SUBTYPE only allowed with TYPE Object");
    if (id !== undefined && (Object.keys(id.attrs).length > 0 || !/^[A-Za-z0-9 _.-]{1,100}$/.test(id.text))) block("ID not allowed for this request type");
  }
}

export function assertExportOnly(xml: string): void {
  try {
    checkText(xml);
    secondLayer(xml);
    const root = parse(xml);
    validate(root);
    crossChecks(root);
  } catch (e) {
    if (e instanceof WriteBlockedError) throw e;
    throw new WriteBlockedError(`guard failed closed: ${e instanceof Error ? e.message : "unknown"}`);
  }
}
