import { describe, expect, it } from "vitest";
import { assertExportOnly, WriteBlockedError } from "../src/tally/guard";

const wrap = (v: string) => `<ENVELOPE><HEADER><TALLYREQUEST>${v}</TALLYREQUEST></HEADER><BODY/></ENVELOPE>`;
const ok = wrap("Export");

describe("assertExportOnly", () => {
  it("passes a valid Export envelope", () => {
    expect(() => assertExportOnly(ok)).not.toThrow();
  });
  it("passes two Export envelopes", () => {
    expect(() => assertExportOnly(ok + ok)).not.toThrow();
  });
  it.each(["Import", "Create", "Alter", "Delete", "Cancel", "export", "EXPORT", "", " Export", "Export ", "Export\n"])(
    "rejects value %j",
    (v) => {
      expect(() => assertExportOnly(wrap(v))).toThrow(WriteBlockedError);
    },
  );
  it("rejects XML with no TALLYREQUEST", () => {
    expect(() => assertExportOnly("<ENVELOPE/>")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly("")).toThrow(WriteBlockedError);
  });
  it("rejects malformed XML", () => {
    expect(() => assertExportOnly("<ENVELOPE><TALLYREQUEST>Export")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly("<TALLYREQUEST>Export</TALLYREQUEST></TALLYREQUEST>")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly("<TALLYREQUEST>Export</TALLYREQUEST><TALLYREQUEST>")).toThrow(WriteBlockedError);
  });
  it("rejects when the second envelope is a write", () => {
    expect(() => assertExportOnly(ok + wrap("Import"))).toThrow(WriteBlockedError);
  });
  it("rejects an Export envelope with a write request hidden in the body", () => {
    const x = `<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST></HEADER><BODY><X><TALLYREQUEST>Import</TALLYREQUEST></X></BODY></ENVELOPE>`;
    expect(() => assertExportOnly(x)).toThrow(WriteBlockedError);
  });
  it("rejects TALLYREQUEST hidden in comments or CDATA", () => {
    expect(() => assertExportOnly(ok + "<!-- <TALLYREQUEST>Export</TALLYREQUEST> -->")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(ok + "<![CDATA[<TALLYREQUEST>Import</TALLYREQUEST>]]>")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly("<!-- <TALLYREQUEST>Import</TALLYREQUEST> -->" + ok)).toThrow(WriteBlockedError);
  });
  it("rejects CDATA-wrapped value", () => {
    expect(() => assertExportOnly(wrap("<![CDATA[Import]]>"))).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(wrap("<![CDATA[Export]]>"))).toThrow(WriteBlockedError);
  });
  it("rejects entity-encoded names and values", () => {
    expect(() => assertExportOnly(ok + "&lt;TALLYREQUEST&gt;Import&lt;/TALLYREQUEST&gt;")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(ok + "<TALLY&#82;EQUEST>Import</TALLY&#82;EQUEST>")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(wrap("Imp&#111;rt"))).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(wrap("Expo&#114;t"))).toThrow(WriteBlockedError);
  });
  it("rejects other casing, attributes, namespace prefix, self-closing", () => {
    expect(() => assertExportOnly("<tallyrequest>Import</tallyrequest>")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(ok + "<tallyrequest>Export</tallyrequest>")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly('<TALLYREQUEST a="1">Import</TALLYREQUEST>')).toThrow(WriteBlockedError);
    expect(() => assertExportOnly('<TALLYREQUEST a="1">Export</TALLYREQUEST>')).toThrow(WriteBlockedError);
    expect(() => assertExportOnly("<x:TALLYREQUEST>Import</x:TALLYREQUEST>")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly(ok + "<TALLYREQUEST/>")).toThrow(WriteBlockedError);
    expect(() => assertExportOnly("<TALLYREQUEST >Export</TALLYREQUEST >")).toThrow(WriteBlockedError);
  });
  it("rejects non-string input", () => {
    expect(() => assertExportOnly(undefined as unknown as string)).toThrow(WriteBlockedError);
  });
});
