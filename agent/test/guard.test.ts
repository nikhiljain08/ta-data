import { describe, expect, it } from "vitest";
import { ALLOWED_ELEMENTS, assertExportOnly, EXPORT_REQUEST_VALUE, WriteBlockedError } from "../src/tally/guard";

const OK = "<TALLYREQUEST>Export</TALLYREQUEST>";
const env = (hdr: string, body = "<BODY/>") => `<ENVELOPE><HEADER><VERSION>1</VERSION>${hdr}</HEADER>${body}</ENVELOPE>`;
const valid = (type = "Data") => env(`${OK}<TYPE>${type}</TYPE><ID>Day Book</ID>`);
const blocked = (x: unknown) => expect(() => assertExportOnly(x as string)).toThrow(WriteBlockedError);

const collection = `<?xml version="1.0" encoding="utf-8"?><ENVELOPE><HEADER><VERSION>1</VERSION>${OK}<TYPE>Collection</TYPE><ID>X</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT><SVCURRENTCOMPANY>A &amp; B</SVCURRENTCOMPANY></STATICVARIABLES><TDL><TDLMESSAGE><COLLECTION NAME="X" ISMODIFY="No"><TYPE>Ledger</TYPE><FETCH>Name</FETCH><NATIVEMETHOD>Name</NATIVEMETHOD><FILTER>F</FILTER></COLLECTION><SYSTEM TYPE="Formulae" NAME="F">$Name != ""</SYSTEM></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`;

describe("assertExportOnly: accepts", () => {
  it("valid envelopes", () => {
    expect(assertExportOnly(valid("Data"))).toBeUndefined();
    expect(() => assertExportOnly(valid("Collection"))).not.toThrow();
    expect(() => assertExportOnly(valid("Object"))).not.toThrow();
  });
  it("inline collection with declaration", () => {
    expect(() => assertExportOnly(collection)).not.toThrow();
  });
  it("exposes the single allowed value and element list", () => {
    expect(EXPORT_REQUEST_VALUE).toBe("Export");
    expect(ALLOWED_ELEMENTS).toContain("ENVELOPE");
  });
});

describe("assertExportOnly: request value", () => {
  it.each(["Import", "Import Data", "Create", "Alter", "Delete", "Cancel", "export", "EXPORT", "", " Export", "Export ", "Export\n"])(
    "rejects %j",
    (v) => blocked(env(`<TALLYREQUEST>${v}</TALLYREQUEST><TYPE>Data</TYPE>`)),
  );
  it("rejects missing / duplicate / misplaced request", () => {
    blocked("<ENVELOPE/>");
    blocked(env("<TYPE>Data</TYPE>"));
    blocked(env(`${OK}${OK}<TYPE>Data</TYPE>`));
    blocked(env(`${OK}<TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE>`));
    blocked(env(`${OK}<TYPE>Data</TYPE>`, `<BODY><X>${OK}</X></BODY>`));
    blocked(env(`${OK}<TYPE>Data</TYPE>`, `<BODY>${OK}</BODY>`));
  });
  it("rejects bad or missing TYPE", () => {
    blocked(valid("Function"));
    blocked(valid("data"));
    blocked(valid(""));
    blocked(env(OK));
  });
  it("rejects tag disguises", () => {
    blocked(env(`<tallyrequest>Export</tallyrequest><TYPE>Data</TYPE>`));
    blocked(env(`<TALLYREQUEST a="1">Export</TALLYREQUEST><TYPE>Data</TYPE>`));
    blocked(env(`<x:TALLYREQUEST>Export</x:TALLYREQUEST><TYPE>Data</TYPE>`));
    blocked(env(`<TALLYREQUEST/><TYPE>Data</TYPE>`));
    blocked(env(`<TALLYREQUEST><![CDATA[Export]]></TALLYREQUEST><TYPE>Data</TYPE>`));
    blocked(env(`<TALLY&#82;EQUEST>Export</TALLY&#82;EQUEST><TYPE>Data</TYPE>`));
    blocked(env(`<TALLYREQUEST>Expo&#114;t</TALLYREQUEST><TYPE>Data</TYPE>`));
  });
});

describe("assertExportOnly: decoys and XML features", () => {
  const body = "<BODY><IMPORTDATA><REQUESTDATA><TALLYMESSAGE><VOUCHER ACTION=\"Create\"/></TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY>";
  it("comment decoy holding ]]>", () => blocked(`<!-- ]]> ${OK} -->` + env(`<TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE>`, body)));
  it("cdata decoy holding -->", () => blocked(`<![CDATA[ --> ${OK} ]]><ENVELOPE/>`));
  it("PI decoy", () => blocked(`<?x ${OK}?>` + valid()));
  it("any comment inside", () => blocked(env(`${OK}<TYPE>Data</TYPE><!-- hi -->`)));
  it("any CDATA inside", () => blocked(env(`${OK}<TYPE>Data</TYPE><ID><![CDATA[x]]></ID>`)));
  it("DOCTYPE / entity expansion", () => {
    blocked(`<!DOCTYPE ENVELOPE [<!ENTITY e "&#60;TALLY&#82;EQUEST&#62;Import&#60;/TALLY&#82;EQUEST&#62;">]>` + env(`${OK}<TYPE>Data</TYPE>&e;`));
    blocked(`<!DOCTYPE ENVELOPE>` + valid());
  });
  it("odd declarations", () => {
    blocked(`<?xml version="1.0" encoding="UTF-7"?>` + valid());
    blocked(`<?xml version="1.0" encoding="utf-16"?>` + valid());
    blocked(`<?xml version="1.0" standalone="yes"?>` + valid());
    expect(() => assertExportOnly(`<?xml version="1.0" encoding="UTF-8"?>` + valid())).not.toThrow();
  });
  it("leading BOM / whitespace / text", () => {
    blocked("\uFEFF" + valid());
    blocked(" " + valid());
    blocked("x" + valid());
  });
  it("trailing content and multiple roots", () => {
    blocked(valid() + valid());
    blocked(valid() + "junk");
    blocked(valid() + "<!-- c -->");
    blocked(valid() + env(`<TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE>`));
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

describe("assertExportOnly: write routes inside an Export envelope", () => {
  it.each([
    "IMPORTDATA", "REQUESTDATA", "TALLYMESSAGE", "FUNCTION", "EXECUTE", "IMPORTX", "importdata", "Function",
  ])("denies element %s", (n) => blocked(env(`${OK}<TYPE>Data</TYPE>`, `<BODY><${n}/></BODY>`)));
  it("denies import body with ACTION", () => {
    blocked(env(`${OK}<TYPE>Data</TYPE>`, `<BODY><IMPORTDATA><REQUESTDATA><TALLYMESSAGE><LEDGER NAME="x" ACTION="Delete"/></TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY>`));
  });
  it("denies ACTION attribute any case, even on allowed elements", () => {
    blocked(env(`${OK}<TYPE>Data</TYPE>`, `<BODY><DESC ACTION="Delete"/></BODY>`));
    blocked(env(`${OK}<TYPE>Data</TYPE>`, `<BODY><DESC action="x"/></BODY>`));
  });
  it("denies inline TDL FUNCTION with Function type", () => {
    blocked(env(`${OK}<TYPE>Function</TYPE><ID>F</ID>`, `<BODY><DESC><TDL><TDLMESSAGE><FUNCTION NAME="F"><ACTION>New Object: Ledger</ACTION></FUNCTION></TDLMESSAGE></TDL></DESC></BODY>`));
  });
  it("denies unknown elements and attributes, naming the element", () => {
    expect(() => assertExportOnly(env(`${OK}<TYPE>Data</TYPE>`, `<BODY><LEDGER/></BODY>`))).toThrow(/LEDGER/);
    blocked(env(`${OK}<TYPE>Data</TYPE>`, `<BODY><DESC FOO="1"/></BODY>`));
    blocked(env(`${OK}<TYPE>Data</TYPE>`, `<BODY><DESC TYPE="x"/></BODY>`));
  });
  it("allows SV* variables", () => {
    expect(() => assertExportOnly(env(`${OK}<TYPE>Data</TYPE>`, `<BODY><DESC><STATICVARIABLES><SVFROMDATE>20240401</SVFROMDATE></STATICVARIABLES></DESC></BODY>`))).not.toThrow();
  });
});
