import { describe, expect, it } from "vitest";
import { SaxesParser } from "saxes";
import { assertExportOnly, WriteBlockedError } from "../src/tally/guard";
import { ENTITY_ORDER, type EntityName } from "../src/tally/entities";
import { buildCollectionRequest, RequestBuildError } from "../src/tally/requests";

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
