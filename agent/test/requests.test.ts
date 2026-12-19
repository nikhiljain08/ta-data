import { describe, expect, it } from "vitest";
import { SaxesParser } from "saxes";
import { assertExportOnly, WriteBlockedError } from "../src/tally/guard";
import { ENTITY_ORDER, ENTITY_SPECS, type EntityName } from "../src/tally/entities";
import { buildCollectionRequest, buildObjectRequest, buildReportRequest, RequestBuildError } from "../src/tally/requests";

const company = "Acme & Sons (P) Ltd.";

describe("buildCollectionRequest", () => {
  it.each(ENTITY_ORDER.map((e) => [e]))("%s passes assertExportOnly (no dates and with dates)", (e) => {
    expect(() => assertExportOnly(buildCollectionRequest(e, { company }))).not.toThrow();
    expect(() => assertExportOnly(buildCollectionRequest(e, { company, fromDate: "20240401", toDate: "20250331" }))).not.toThrow();
    expect(() => assertExportOnly(buildCollectionRequest(e, { company, fromDate: "20240401" }))).not.toThrow();
  });
  it("has the exact compact shape for ledgers", () => {
    const x = buildCollectionRequest("ledgers", { company: "Acme", fromDate: "20240401", toDate: "20250331" });
    expect(x.startsWith("<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>TSLedgers</ID></HEADER><BODY><DESC>")).toBe(true);
    expect(x).toContain("<STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT><SVCURRENTCOMPANY>Acme</SVCURRENTCOMPANY><SVFROMDATE>20240401</SVFROMDATE><SVTODATE>20250331</SVTODATE></STATICVARIABLES>");
    expect(x).toContain('<TDL><TDLMESSAGE><COLLECTION NAME="TSLedgers" ISMODIFY="No" ISINITIALIZE="Yes" ISOPTION="No" ISINTERNAL="No"><TYPE>Ledger</TYPE><FETCH>');
    expect(x.endsWith("</COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>")).toBe(true);
    expect(x).not.toMatch(/>\s+</);
    expect(x).not.toMatch(/\n/);
  });
  it("is deterministic and carries its own collection (no TDL file reference)", () => {
    expect(buildCollectionRequest("vouchers", { company })).toBe(buildCollectionRequest("vouchers", { company }));
    expect(buildCollectionRequest("vouchers", { company })).not.toMatch(/\.tdl|<TDLFILE|SVTDL/i);
  });
  it("collection TYPE is the Tally object type of each entity", () => {
    const want: Record<Exclude<EntityName, "companies">, string> = {
      ledger_groups: "Group", ledgers: "Ledger", units: "Unit", stock_groups: "StockGroup", godowns: "Godown",
      voucher_types: "VoucherType", stock_items: "StockItem", vouchers: "Voucher", purchase_orders: "Voucher",
    };
    for (const e of ENTITY_ORDER) expect(buildCollectionRequest(e, { company })).toContain(`<TYPE>${want[e as keyof typeof want]}</TYPE><FETCH>`);
  });
  it("purchase orders filter on the Purchase Order voucher type with a plain formula (no $$)", () => {
    const x = buildCollectionRequest("purchase_orders", { company });
    expect(x).toContain("<FILTER>TSIsPO</FILTER>");
    expect(x).toContain('<SYSTEM TYPE="Formulae" NAME="TSIsPO">$VoucherTypeName = "Purchase Order"</SYSTEM>');
    expect(buildCollectionRequest("vouchers", { company })).not.toContain("<FILTER>");
  });
  it("never uses $$ functions anywhere except the one allowed export-format value", () => {
    for (const e of ENTITY_ORDER) {
      const x = buildCollectionRequest(e, { company }).replace("<SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>", "");
      expect(x).not.toContain("$$");
    }
  });
  it("request is well-formed XML and its single request tag is Export", () => {
    for (const e of ENTITY_ORDER) {
      const x = buildCollectionRequest(e, { company });
      const p = new SaxesParser();
      let n = 0;
      p.on("error", (er) => { throw er; });
      p.on("opentag", () => n++);
      p.write(x).close();
      expect(n).toBeGreaterThan(8);
      expect(x.split("<TALLYREQUEST>Export</TALLYREQUEST>").length - 1).toBe(1);
      expect(x).not.toMatch(/Import|IMPORTDATA|REQUESTDATA/i);
    }
  });

  describe("escaping and validation", () => {
    it("XML-escapes the company name", () => {
      const x = buildCollectionRequest("units", { company: "A & B's (X)" });
      expect(x).toContain("<SVCURRENTCOMPANY>A &amp; B&apos;s (X)</SVCURRENTCOMPANY>");
      expect(() => assertExportOnly(x)).not.toThrow();
    });
    it("escape covers all five characters (for values the pattern may later allow)", async () => {
      const { escapeXml } = await import("../src/tally/requests");
      expect(escapeXml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&apos;");
      expect(escapeXml("a&amp;b")).toBe("a&amp;amp;b");
    });
    it.each([
      "",
      "A".repeat(257),
      "x</SVCURRENTCOMPANY><TALLYREQUEST>Import</TALLYREQUEST>",
      "a<b",
      'a"b',
      "a\nb",
      "a\u0000b",
      "名前",
      "a;b",
      "$$Fn:x",
      "<![CDATA[x]]>",
      "a\\b",
      " ".repeat(0),
    ])("rejects company %j before building, with a clear error", (c) => {
      expect(() => buildCollectionRequest("ledgers", { company: c })).toThrow(RequestBuildError);
      expect(() => buildCollectionRequest("ledgers", { company: c })).toThrow(/company/i);
    });
    it("a long valid company (256) is accepted by builder and guard", () => {
      const c = "A".repeat(256);
      expect(() => assertExportOnly(buildCollectionRequest("ledgers", { company: c }))).not.toThrow();
    });
    it("non-string company is rejected", () => {
      expect(() => buildCollectionRequest("ledgers", { company: undefined as unknown as string })).toThrow(RequestBuildError);
      expect(() => buildCollectionRequest("ledgers", { company: 5 as unknown as string })).toThrow(RequestBuildError);
    });
    it.each(["2024-04-01", "2024040", "202404011", "abcdefgh", "20241301", "20240230", "20230229", "00000000", "20240431", ""])(
      "rejects date %j",
      (d) => {
        expect(() => buildCollectionRequest("vouchers", { company, fromDate: d })).toThrow(RequestBuildError);
        expect(() => buildCollectionRequest("vouchers", { company, toDate: d })).toThrow(RequestBuildError);
      },
    );
    it("accepts a leap day, rejects from > to", () => {
      expect(() => buildCollectionRequest("vouchers", { company, fromDate: "20240229", toDate: "20240229" })).not.toThrow();
      expect(() => buildCollectionRequest("vouchers", { company, fromDate: "20240302", toDate: "20240301" })).toThrow(RequestBuildError);
    });
    it("unknown entity is rejected", () => {
      expect(() => buildCollectionRequest("bogus" as EntityName, { company })).toThrow(RequestBuildError);
      expect(() => buildCollectionRequest("__proto__" as EntityName, { company })).toThrow(RequestBuildError);
    });
    it("a request the builder emits is never something the guard would block (company grid)", () => {
      for (const c of ["A", "a b", "A.B,C", "A&B", "A'B", "(A)/B_C-D", "1", "x".repeat(256)]) {
        expect(() => assertExportOnly(buildCollectionRequest("ledgers", { company: c }))).not.toThrow(WriteBlockedError);
      }
    });
  });
});

describe("company list request", () => {
  it("is an Export of the Company collection, needs no company name and passes the guard", () => {
    const x = buildCollectionRequest("companies", {});
    expect(x).toContain("<TYPE>Company</TYPE><FETCH>");
    expect(x).not.toContain("SVCURRENTCOMPANY");
    expect(x.split("<TALLYREQUEST>Export</TALLYREQUEST>").length - 1).toBe(1);
    assertExportOnly(x);
  });
  it("every other entity still requires a company name", () => {
    expect(() => buildCollectionRequest("units", {})).toThrow(RequestBuildError);
  });
});

describe("single-object request (Plan 0)", () => {
  it("builds an export of one ledger by name that the guard accepts", () => {
    const x = buildObjectRequest("Ledger", "Test Customer A", "Abc Company");
    expect(x).toContain("<TYPE>Object</TYPE><SUBTYPE>Ledger</SUBTYPE><ID TYPE=\"Name\">Test Customer A</ID>");
    expect(() => assertExportOnly(x)).not.toThrow();
  });
  it("escapes the name and accepts names with & and quotes", () => {
    const x = buildObjectRequest("Ledger", "A & B's (Pvt)", "Abc Company");
    expect(x).toContain("A &amp; B&apos;s (Pvt)");
    expect(() => assertExportOnly(x)).not.toThrow();
  });
  it("refuses an unknown type, a bad name or a bad company before anything is built", () => {
    expect(() => buildObjectRequest("Nope", "x", "Abc Company")).toThrow(RequestBuildError);
    expect(() => buildObjectRequest("Ledger", "x<y", "Abc Company")).toThrow(RequestBuildError);
    expect(() => buildObjectRequest("Ledger", "", "Abc Company")).toThrow(RequestBuildError);
    expect(() => buildObjectRequest("Ledger", "x", "bad<co")).toThrow(RequestBuildError);
  });
  it("the guard blocks every unsafe variation of an object request", () => {
    const ok = buildObjectRequest("Ledger", "Cash", "Abc Company");
    const bad = [
      ok.replace("<TALLYREQUEST>Export</TALLYREQUEST>", "<TALLYREQUEST>Import</TALLYREQUEST>"),
      ok.replace(' TYPE="Name"', ""),
      ok.replace('TYPE="Name"', 'TYPE="Name" ACTION="Create"'),
      ok.replace("<SUBTYPE>Ledger</SUBTYPE>", "<SUBTYPE>Nothing</SUBTYPE>"),
      ok.replace("<SUBTYPE>Ledger</SUBTYPE>", ""),
      ok.replace("<TYPE>Object</TYPE>", "<TYPE>Data</TYPE>"),
      ok.replace("<TYPE>Object</TYPE>", "<TYPE>Collection</TYPE>"),
      ok.replace("</DESC>", "<TDL><TDLMESSAGE><COLLECTION NAME=\"TSx\"><TYPE>Ledger</TYPE></COLLECTION></TDLMESSAGE></TDL></DESC>"),
      ok.replace(">Cash<", "><TALLYMESSAGE/>Cash<"),
    ];
    for (const x of bad) expect(() => assertExportOnly(x), x).toThrow(WriteBlockedError);
  });
  it("a collection request cannot use the looser object ID or a SUBTYPE", () => {
    const c = buildCollectionRequest("ledgers", { company: "Abc Company" });
    expect(() => assertExportOnly(c.replace("<ID>TSLedgers</ID>", "<ID>TS & Ledgers</ID>"))).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(c.replace("<ID>TSLedgers</ID>", '<ID TYPE="Name">TSLedgers</ID>'))).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(c.replace("</TYPE><ID>", "</TYPE><SUBTYPE>Ledger</SUBTYPE><ID>"))).toThrow(WriteBlockedError);
  });
});

describe("report request (Plan 0)", () => {
  it("builds a Trial Balance export the guard accepts", () => {
    const x = buildReportRequest("Trial Balance", "Abc Company", "20260401", "20270331");
    expect(x).toContain("<TYPE>Data</TYPE><ID>Trial Balance</ID>");
    expect(() => assertExportOnly(x)).not.toThrow();
  });
  it("can ask for one row per ledger (EXPLODEFLAG Yes) and the guard accepts only that value", () => {
    const x = buildReportRequest("Trial Balance", "Abc Company", "20260401", "20270331", true);
    expect(x).toContain("<EXPLODEFLAG>Yes</EXPLODEFLAG>");
    expect(() => assertExportOnly(x)).not.toThrow();
    expect(() => assertExportOnly(x.replace("<EXPLODEFLAG>Yes", "<EXPLODEFLAG>No"))).toThrow(WriteBlockedError);
  });
  it("Group Summary for one group: builds, escapes the name, and refuses a bad one", () => {
    const x = buildReportRequest("Group Summary", "Abc Company", "20260401", "20270331", false, "Sundry Debtors");
    expect(x).toContain("<GROUPNAME>Sundry Debtors</GROUPNAME>");
    expect(() => assertExportOnly(x)).not.toThrow();
    expect(() => assertExportOnly(x.replace("Sundry Debtors", "x<y"))).toThrow(WriteBlockedError);
    expect(() => buildReportRequest("Group Summary", "Abc Company", "20260401", "20270331", false, "a<b")).toThrow(RequestBuildError);
  });
  it("refuses bad names, companies and dates before building", () => {
    expect(() => buildReportRequest("Trial<Balance", "Abc Company", "20260401", "20270331")).toThrow(RequestBuildError);
    expect(() => buildReportRequest("Trial Balance", "bad<co", "20260401", "20270331")).toThrow(RequestBuildError);
    expect(() => buildReportRequest("Trial Balance", "Abc Company", "20270331", "20260401")).toThrow(RequestBuildError);
    expect(() => buildReportRequest("Trial Balance", "Abc Company", "2026", "20270331")).toThrow(RequestBuildError);
  });
  it("the guard still blocks a report request that is changed into a write", () => {
    const x = buildReportRequest("Trial Balance", "Abc Company", "20260401", "20270331");
    expect(() => assertExportOnly(x.replace("<TALLYREQUEST>Export</TALLYREQUEST>", "<TALLYREQUEST>Import</TALLYREQUEST>"))).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(x.replace("</STATICVARIABLES>", "</STATICVARIABLES><IMPORTDATA/>"))).toThrow(WriteBlockedError);
  });
});

describe("calculated fields are never requested (D64)", () => {
  it("no request for ledgers or stock items asks Tally for a balance, rate or value", () => {
    for (const e of ["ledgers", "stock_items"] as const) {
      const x = buildCollectionRequest(e, { company: "Abc Company", fromDate: "20260401", toDate: "20270331" });
      expect(x, e).not.toMatch(/OpeningBalance|ClosingBalance|OpeningRate|ClosingRate|OpeningValue|ClosingValue/);
    }
  });
  it("the fields stay in the contract (null until filled from a report)", () => {
    const x = ENTITY_SPECS.ledgers.fields.map((f) => f.out);
    expect(x).toContain("opening_balance");
    expect(x).toContain("closing_balance");
  });
});

describe("slice requests", () => {
  it("an AlterID slice passes the guard and escapes the comparison", () => {
    const x = buildCollectionRequest("stock_items", { company: "H. S. CONTRACTS", alter: { from: 2, to: 26 } });
    expect(x).toContain("$AlterID >= 2 And $AlterID &lt;= 26");
    expect(() => assertExportOnly(x)).not.toThrow();
  });
  it("an ids-only request fetches only AlterID and passes the guard", () => {
    const x = buildCollectionRequest("vouchers", { company: "X", fromDate: "20260401", toDate: "20260430", idsOnly: true });
    expect(x).toContain("<FETCH>AlterID</FETCH>");
    expect(x).not.toContain("<FETCH>Narration");
    expect(() => assertExportOnly(x)).not.toThrow();
  });
  it("a bad range is refused", () => {
    expect(() => buildCollectionRequest("units", { company: "X", alter: { from: 5, to: 1 } })).toThrow();
  });
});
