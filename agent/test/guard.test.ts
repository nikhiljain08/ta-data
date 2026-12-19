import { describe, expect, it } from "vitest";
import {
  ALLOWED_ELEMENTS,
  assertExportOnly,
  EXPORT_REQUEST_VALUE,
  PARENT_RULES,
  WriteBlockedError,
} from "../src/tally/guard";
import { cases, round2Cases } from "./attack-cases";

const OK = "<TALLYREQUEST>Export</TALLYREQUEST>";
const BODY0 = "<BODY><DESC/></BODY>";
const env = (hdr: string, body = BODY0) => `<ENVELOPE><HEADER><VERSION>1</VERSION>${hdr}</HEADER>${body}</ENVELOPE>`;
const valid = (type = "Data") => env(`${OK}<TYPE>${type}</TYPE><ID>Day Book</ID>`);
const blocked = (x: unknown) => expect(() => assertExportOnly(x as string)).toThrow(WriteBlockedError);
const inDesc = (inner: string, type = "Data") => env(`${OK}<TYPE>${type}</TYPE><ID>X</ID>`, `<BODY><DESC>${inner}</DESC></BODY>`);
const sv = (inner: string) => inDesc(`<STATICVARIABLES>${inner}</STATICVARIABLES>`);
const tdl = (inner: string) => inDesc(`<TDL><TDLMESSAGE>${inner}</TDLMESSAGE></TDL>`, "Collection");
const coll = (inner: string, attrs = 'NAME="TSLedgers"') => tdl(`<COLLECTION ${attrs}>${inner}</COLLECTION>`);

const minimalData = `<?xml version="1.0" encoding="utf-8"?>${inDesc(
  `<STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT><SVCURRENTCOMPANY>A &amp; B Co</SVCURRENTCOMPANY><SVFROMDATE>20240401</SVFROMDATE><SVTODATE>20250331</SVTODATE></STATICVARIABLES>`,
)}`;
const minimalCollection = env(
  `${OK}<TYPE>Collection</TYPE><ID>TSLedgers</ID>`,
  `<BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES><TDL><TDLMESSAGE><COLLECTION NAME="TSLedgers" ISMODIFY="No" ISINITIALIZE="Yes" ISOPTION="No" ISINTERNAL="No"><TYPE>Ledger</TYPE><FETCH>Name, Parent</FETCH><NATIVEMETHOD>Name</NATIVEMETHOD><FILTER>TSNotEmpty</FILTER></COLLECTION><SYSTEM TYPE="Formulae" NAME="TSNotEmpty">$Name &lt;&gt; ""</SYSTEM></TDLMESSAGE></TDL></DESC></BODY>`,
);

describe("accepts legitimate exports", () => {
  it("minimal Data export (with declaration)", () => {
    expect(assertExportOnly(minimalData)).toBeUndefined();
  });
  it("minimal Collection export", () => {
    expect(() => assertExportOnly(minimalCollection)).not.toThrow();
  });
  it("Data and Collection header types; a bare Object header is refused (an object needs SUBTYPE and a named ID)", () => {
    for (const t of ["Data", "Collection"]) expect(() => assertExportOnly(valid(t))).not.toThrow();
    expect(() => assertExportOnly(valid("Object"))).toThrow(WriteBlockedError);
  });
  it("declaration with UTF-8 casing", () => {
    expect(() => assertExportOnly(`<?xml version="1.0" encoding="UTF-8"?>` + valid())).not.toThrow();
  });
  it("exposes constants", () => {
    expect(EXPORT_REQUEST_VALUE).toBe("Export");
    expect(ALLOWED_ELEMENTS).toContain("ENVELOPE");
    expect(PARENT_RULES.COLLECTION).toEqual(["TDLMESSAGE"]);
    expect([...ALLOWED_ELEMENTS].sort()).toEqual(Object.keys(PARENT_RULES).sort());
  });
});

describe("request value", () => {
  it.each(["Import", "Import Data", "Create", "Alter", "Delete", "Cancel", "export", "EXPORT", "", " Export", "Export ", "Export\n"])(
    "rejects %j",
    (v) => blocked(env(`<TALLYREQUEST>${v}</TALLYREQUEST><TYPE>Data</TYPE><ID>X</ID>`)),
  );
  it("rejects missing / duplicate / misplaced request", () => {
    blocked("<ENVELOPE/>");
    blocked(env("<TYPE>Data</TYPE><ID>X</ID>"));
    blocked(env(`${OK}${OK}<TYPE>Data</TYPE><ID>X</ID>`));
    blocked(env(`${OK}<TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>X</ID>`));
    blocked(env(`${OK}<TYPE>Data</TYPE><ID>X</ID>`, `<BODY><X>${OK}</X></BODY>`));
    blocked(env(`${OK}<TYPE>Data</TYPE><ID>X</ID>`, `<BODY>${OK}</BODY>`));
  });
  it("rejects bad or missing TYPE", () => {
    blocked(valid("Function"));
    blocked(valid("data"));
    blocked(valid(""));
    blocked(env(OK));
  });
  it("rejects tag disguises", () => {
    for (const t of [
      `<tallyrequest>Export</tallyrequest>`,
      `<TALLYREQUEST a="1">Export</TALLYREQUEST>`,
      `<x:TALLYREQUEST>Export</x:TALLYREQUEST>`,
      `<TALLYREQUEST/>`,
      `<TALLYREQUEST><![CDATA[Export]]></TALLYREQUEST>`,
      `<TALLY&#82;EQUEST>Export</TALLY&#82;EQUEST>`,
      `<TALLYREQUEST>Expo&#114;t</TALLYREQUEST>`,
    ]) blocked(env(`${t}<TYPE>Data</TYPE><ID>X</ID>`));
  });
});

describe("decoys and XML features", () => {
  const body = '<BODY><IMPORTDATA><REQUESTDATA><TALLYMESSAGE><VOUCHER ACTION="Create"/></TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY>';
  it("comment decoy holding ]]>", () => blocked(`<!-- ]]> ${OK} -->` + env(`<TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>X</ID>`, body)));
  it("cdata decoy", () => blocked(`<![CDATA[ --> ${OK} ]]><ENVELOPE/>`));
  it("PI decoy", () => blocked(`<?x ${OK}?>` + valid()));
  it("any comment / CDATA inside", () => {
    blocked(env(`${OK}<TYPE>Data</TYPE><ID>X</ID><!-- hi -->`));
    blocked(env(`${OK}<TYPE>Data</TYPE><ID><![CDATA[x]]></ID>`));
  });
  it("DOCTYPE / entity expansion", () => {
    blocked(`<!DOCTYPE ENVELOPE [<!ENTITY e "&#60;TALLY&#82;EQUEST&#62;Import&#60;/TALLY&#82;EQUEST&#62;">]>` + valid());
    blocked(`<!DOCTYPE ENVELOPE>` + valid());
  });
  it("odd declarations", () => {
    blocked(`<?xml version="1.0" encoding="UTF-7"?>` + valid());
    blocked(`<?xml version="1.0" encoding="utf-16"?>` + valid());
    blocked(`<?xml version="1.0" standalone="yes"?>` + valid());
  });
  it("leading BOM / whitespace / text, trailing content", () => {
    blocked("\uFEFF" + valid());
    blocked(" " + valid());
    blocked("x" + valid());
    blocked(valid() + valid());
    blocked(valid() + "junk");
    blocked(valid() + "<!-- c -->");
    blocked(valid() + "\n");
  });
  it("malformed documents", () => {
    blocked("<ENVELOPE><HEADER>" + OK);
    blocked("<<<");
    blocked(valid().replace("</ENVELOPE>", ""));
    blocked(valid().replace("</HEADER>", "</HEADERX>"));
    blocked(OK);
  });
  it("bad inputs", () => {
    blocked(undefined);
    blocked(null);
    blocked(42);
    blocked("");
    blocked("<ENVELOPE>" + "a".repeat(1_000_001) + "</ENVELOPE>");
  });
});

describe("shape and placement (round 2)", () => {
  it("requires VERSION, TALLYREQUEST, TYPE, ID in order, once each", () => {
    blocked(`<ENVELOPE><HEADER>${OK}<TYPE>Data</TYPE><ID>X</ID></HEADER>${BODY0}</ENVELOPE>`);
    blocked(`<ENVELOPE><HEADER><VERSION>1</VERSION><TYPE>Data</TYPE>${OK}<ID>X</ID></HEADER>${BODY0}</ENVELOPE>`);
    blocked(`<ENVELOPE><HEADER><VERSION>1</VERSION>${OK}<TYPE>Data</TYPE><TYPE>Data</TYPE><ID>X</ID></HEADER>${BODY0}</ENVELOPE>`);
  });
  it("HEADER children are text-only", () => {
    blocked(`<ENVELOPE><HEADER><VERSION>1</VERSION>${OK}<TYPE>Data<ID/></TYPE><ID>X</ID></HEADER>${BODY0}</ENVELOPE>`);
    blocked(`<ENVELOPE><HEADER><VERSION>1</VERSION>${OK}<TYPE>Data</TYPE><ID>a b<ID/></ID></HEADER>${BODY0}</ENVELOPE>`);
  });
  it("whitespace between elements is rejected", () => {
    blocked(valid().replace("<HEADER>", "<HEADER> "));
  });
  it("ID charset", () => {
    blocked(env(`${OK}<TYPE>Data</TYPE><ID>$$X</ID>`));
    blocked(env(`${OK}<TYPE>Data</TYPE><ID>a &lt;b&gt;</ID>`));
  });
  it("BODY holds exactly one DESC", () => {
    blocked(env(`${OK}<TYPE>Data</TYPE><ID>X</ID>`, "<BODY/>"));
    blocked(env(`${OK}<TYPE>Data</TYPE><ID>X</ID>`, "<BODY><DESC/><DESC/></BODY>"));
  });
  it("TDL only for TYPE Collection", () => {
    blocked(inDesc(`<TDL><TDLMESSAGE><COLLECTION NAME="TSX"><TYPE>Ledger</TYPE></COLLECTION></TDLMESSAGE></TDL>`, "Data"));
    expect(() => assertExportOnly(coll("<TYPE>Ledger</TYPE>"))).not.toThrow();
  });
  it("misplaced element message names element and parent", () => {
    expect(() => assertExportOnly(env(`${OK}<TYPE>Data</TYPE><ID>X</ID>`, "<BODY><TYPE>Data</TYPE></BODY>"))).toThrow(/TYPE.*BODY/);
  });
});

describe("static variables (exact allow-list)", () => {
  it.each(["SVIMPORT", "SVEXPORTLOCATION", "SVCURRENTDATE", "SVFOO"])("denies %s", (n) => blocked(sv(`<${n}>1</${n}>`)));
  it("denies duplicates, children, bad values", () => {
    blocked(sv("<SVFROMDATE>20240101</SVFROMDATE><SVFROMDATE>20240102</SVFROMDATE>"));
    blocked(sv("<SVFROMDATE>2024<ID/>0101</SVFROMDATE>"));
    blocked(sv("<SVFROMDATE>2024-01-01</SVFROMDATE>"));
    blocked(sv("<SVEXPORTFORMAT>$$SysName:HTML</SVEXPORTFORMAT>"));
    blocked(sv("<SVCURRENTCOMPANY></SVCURRENTCOMPANY>"));
    blocked(sv("<SVCURRENTCOMPANY>a\u0001b</SVCURRENTCOMPANY>"));
  });
});

describe("collections and expressions", () => {
  it.each([
    'NAME="Ledger"', 'NAME="TS"+x', 'NAME="TSLedgers" ISMODIFY="Yes"', 'NAME="TSL" ISINITIALIZE="Maybe"',
    'NAME="TSL" ISOPTION="Yes"', 'NAME="TSL" ISINTERNAL="Yes"', 'NAME="TSL" FOO="1"', 'NAME="TSL" ACTION="x"',
    '', `NAME="TS${"a".repeat(70)}"`, 'NAME="TS;x"',
  ])("denies attributes %s", (a) => blocked(coll("<TYPE>Ledger</TYPE>", a)));
  it("requires collection TYPE once", () => {
    blocked(coll(""));
    blocked(coll("<TYPE>Ledger</TYPE><TYPE>Voucher</TYPE>"));
  });
  it.each(["FORMAT", "KEYWORDS", "PARENT", "METHOD", "EXPLODEFLAG", "FILTERS", "COMPUTE", "BELONGSTO", "CHILDOF", "SORT"])(
    "drops %s from inside COLLECTION",
    (n) => blocked(coll(`<TYPE>Ledger</TYPE><${n}>x</${n}>`)),
  );
  it("SYSTEM only TYPE Formulae, TS name, text-only", () => {
    const sys = (a: string, t = "$Name &lt;&gt; \"\"") => tdl(`<COLLECTION NAME="TSL"><TYPE>Ledger</TYPE></COLLECTION><SYSTEM ${a}>${t}</SYSTEM>`);
    expect(() => assertExportOnly(sys('TYPE="Formulae" NAME="TSF"'))).not.toThrow();
    blocked(sys('TYPE="Function" NAME="TSF"'));
    blocked(sys('TYPE="UDF" NAME="TSF"'));
    blocked(sys('NAME="TSF"'));
    blocked(sys('TYPE="Formulae"'));
    blocked(sys('TYPE="Formulae" NAME="F"'));
    blocked(sys('TYPE="Formulae" NAME="TSF"', "a<FILTER>b</FILTER>"));
  });
  it.each([
    "$$CallX", "$$Execute:x", "$$RunIt", "$$SaveFile", "$$CreateX", "$$DeleteX", "$$ImportX", "$$WriteX", "$$PostX",
    "$$AlterX", "$$CancelX", "$$ModifyX", "$$SetX", "$$NewX", "$$UpdateX", "$$RemoveX", "$$FileX", "$$DosX",
    "$$HttpX", "$$UrlX", "$$PrintX", "$$MailX", "$$SysInfoX", "$$ callx", "$$callx",
  ])("denies expression %s", (e) => blocked(coll(`<TYPE>Ledger</TYPE><FILTER>${e}</FILTER>`)));
  it("denies bad characters in expressions", () => {
    for (const e of ["a;b", "a\\b", "a{b}", "a&amp;b", "a[b]", "a%b", "a@b", "a|b", ""]) {
      blocked(coll(`<TYPE>Ledger</TYPE><FETCH>${e}</FETCH>`));
      blocked(coll(`<TYPE>Ledger</TYPE><NATIVEMETHOD>${e}</NATIVEMETHOD>`));
    }
  });
  it("allows single-$ field references and grouping parentheses", () => {
    for (const e of ["$Name", "$Parent", "$ClosingBalance", "($Name = \"A\") + ($Parent = \"B\")"]) {
      expect(() => assertExportOnly(coll(`<TYPE>Ledger</TYPE><FILTER>${e}</FILTER>`))).not.toThrow();
    }
    expect(() => assertExportOnly(coll("<TYPE>Ledger</TYPE><FETCH>Name, Parent.Name</FETCH>"))).not.toThrow();
  });
  it.each([
    "$$ExportObject:x", "$$MakeFile:x", "$$SendMail:x", "$$OpenFile:x", "$$AppendX", "$$CopyFile:x", "$$MoveFile:x",
    "$$Shell:x", "$$Launch", "$$StoreX", "$$Backup", "$$PutX", "$$ChangeX", "$$RejectX", "$$ReadFile:x", "$$AddX:x",
    "$ $Call:x", "$ Name", "$", "$Name$", "a:b", "Call(x)", "x1(y)", "_f($Name)", "$Name:x",
  ])("denies doubtful expression %s", (e) => {
    blocked(coll(`<TYPE>Ledger</TYPE><FILTER>${e}</FILTER>`));
    blocked(coll(`<TYPE>Ledger</TYPE><FETCH>${e}</FETCH>`));
    blocked(coll(`<TYPE>Ledger</TYPE><NATIVEMETHOD>${e}</NATIVEMETHOD>`));
  });
  it("applies the same rule to SYSTEM text", () => {
    blocked(tdl(`<COLLECTION NAME="TSL"><TYPE>Ledger</TYPE></COLLECTION><SYSTEM TYPE="Formulae" NAME="TSF">$$MakeFile:x</SYSTEM>`));
  });
  it.each(["Company", "Group", "Ledger", "Unit", "StockGroup", "StockItem", "Godown", "VoucherType", "Voucher", "Currency", "CostCentre", "Employee"])(
    "allows collection TYPE %s",
    (t) => expect(() => assertExportOnly(coll(`<TYPE>${t}</TYPE>`))).not.toThrow(),
  );
  it.each(["Function", "ledger", "Stock Item", "Report", "UDF", "Ledger "])("denies collection TYPE %j", (t) =>
    blocked(coll(`<TYPE>${t}</TYPE>`)),
  );
  it("SVCURRENTCOMPANY charset", () => {
    for (const c of ["Acme Pvt. Ltd.", "A &amp; B (India)/2024_x-y", "O'Neil, Co"]) {
      expect(() => assertExportOnly(sv(`<SVCURRENTCOMPANY>${c}</SVCURRENTCOMPANY>`))).not.toThrow();
    }
    for (const c of ["a$b", "a;b", "a\\b", "a{b}", "a\"b", "a%b", "a|b", "Caf\u00e9"]) {
      blocked(sv(`<SVCURRENTCOMPANY>${c}</SVCURRENTCOMPANY>`));
    }
  });
  it("redefining built-ins is blocked", () => {
    blocked(coll("<FILTER>F</FILTER><TYPE>Ledger</TYPE>", 'NAME="Ledger" ISMODIFY="Yes"'));
  });
});

describe("denied routes", () => {
  it.each(["IMPORTDATA", "REQUESTDATA", "TALLYMESSAGE", "FUNCTION", "EXECUTE", "IMPORTX", "importdata", "Function"])(
    "denies element %s",
    (n) => blocked(env(`${OK}<TYPE>Data</TYPE><ID>X</ID>`, `<BODY><${n}/></BODY>`)),
  );
  it("denies ACTION attribute any case", () => {
    blocked(inDesc("").replace("<DESC>", '<DESC ACTION="Delete">'));
    blocked(inDesc("").replace("<DESC>", '<DESC action="x">'));
  });
});

describe("reviewer probe attack inputs stay blocked", () => {
  it.each([...cases, ...round2Cases])("%s", (_n, x) => blocked(x));
});

describe("COMPANY_NAME_PATTERN export (used by requests.ts)", () => {
  it("is the exact pattern the guard enforces for SVCURRENTCOMPANY", async () => {
    const { COMPANY_NAME_PATTERN } = await import("../src/tally/guard");
    for (const ok of ["A", "A & B Co.", "X (Y)/Z_1-2", "a'b"]) {
      expect(COMPANY_NAME_PATTERN.test(ok)).toBe(true);
      expect(() => assertExportOnly(sv(`<SVCURRENTCOMPANY>${ok.replace(/&/g, "&amp;").replace(/'/g, "&apos;")}</SVCURRENTCOMPANY>`))).not.toThrow();
    }
    for (const bad of ["", "a<b", "a;b", "名"]) expect(COMPANY_NAME_PATTERN.test(bad)).toBe(false);
  });
});
