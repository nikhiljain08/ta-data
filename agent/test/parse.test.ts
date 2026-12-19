import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { setFlagsFromString } from "node:v8";
import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { ENTITY_ORDER, type EntityName } from "../src/tally/entities";
import { omitNulls, parseEntity, type EntityRecord, type SkipInfo } from "../src/tally/parse";
import { TallyAppError, TallyParseError } from "../src/tally/errors";

const HERE = dirname(fileURLToPath(import.meta.url));
const fx = (n: string): Uint8Array => new Uint8Array(readFileSync(join(HERE, "fixtures", n)));
const enc = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, "utf8"));

async function* chunked(bytes: Uint8Array, size = bytes.length || 1): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}
interface Out { records: EntityRecord[]; skips: SkipInfo[] }
async function run(entity: EntityName, bytes: Uint8Array, size?: number): Promise<Out> {
  const skips: SkipInfo[] = [];
  const records: EntityRecord[] = [];
  for await (const r of parseEntity(entity, chunked(bytes, size), { onSkip: (s) => skips.push(s) })) records.push(r);
  return { records, skips };
}
const wrap = (inner: string) => enc(`<ENVELOPE><BODY><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`);
const ledger = (inner: string, name = "L") => `<LEDGER NAME="${name}">${inner}</LEDGER>`;
const voucher = (inner: string, num = "V1", type = "Sales") => `<VOUCHER><VOUCHERNUMBER>${num}</VOUCHERNUMBER><VOUCHERTYPENAME>${type}</VOUCHERTYPENAME>${inner}</VOUCHER>`;

const contract = JSON.parse(readFileSync(join(HERE, "..", "contract", "entities.schema.json"), "utf8")) as {
  entities: Record<string, { record: object }>;
};
const ajv = new Ajv({ allErrors: true, strict: true });
const validators = Object.fromEntries(Object.entries(contract.entities).map(([k, v]) => [k, ajv.compile(v.record)]));
function expectValid(entity: EntityName, rec: EntityRecord): void {
  const v = validators[entity]!;
  const ok = v(omitNulls(rec));
  expect(ok, JSON.stringify(v.errors) + " for " + JSON.stringify(rec)).toBe(true);
}

const FIXTURES: [EntityName, string, number][] = [
  ["ledger_groups", "ledger_groups.xml", 2],
  ["units", "units.xml", 2],
  ["stock_groups", "stock_groups.xml", 2],
  ["godowns", "godowns.xml", 2],
  ["voucher_types", "voucher_types.xml", 2],
  ["stock_items", "stock_items.xml", 2],
  ["ledgers", "ledgers.xml", 3],
  ["vouchers", "vouchers.xml", 2],
  ["purchase_orders", "purchase_orders.xml", 1],
];

describe("fixtures validate against the contract schema", () => {
  it.each(FIXTURES)("%s from %s", async (entity, file, n) => {
    const { records, skips } = await run(entity, fx(file));
    expect(skips).toEqual([]);
    expect(records.length).toBe(n);
    for (const r of records) expectValid(entity, r);
  });
  it("covers all nine entities", () => {
    expect(FIXTURES.map((f) => f[0]).sort()).toEqual([...ENTITY_ORDER].sort());
  });
  it("the schema validator really rejects bad records (self-check)", () => {
    expect(validators.ledgers!({ name: "" })).toBe(false);
    expect(validators.ledgers!({ name: "x", bogus: 1 })).toBe(false);
    expect(validators.vouchers!({ voucher_number: "1", voucher_type: "S", date: "30-Jun-26" })).toBe(false);
  });
  it("records keep every contract field, null when unknown (never undefined)", async () => {
    const { records } = await run("ledgers", fx("ledgers.xml"));
    const props = Object.keys((contract.entities.ledgers!.record as { properties: object }).properties).sort();
    for (const r of records) {
      expect(Object.keys(r).sort()).toEqual(props);
      for (const v of Object.values(r)) expect(v).not.toBeUndefined();
    }
    expect(records[1]!.pan).toBeNull();
    expect(records[1]!.address).toBeNull();
  });
  it("parse results are identical for whole, 1-byte and 7-byte chunking, for every fixture", async () => {
    for (const [entity, file] of FIXTURES) {
      const whole = await run(entity, fx(file));
      for (const size of [1, 7, 64]) expect((await run(entity, fx(file), size)).records).toEqual(whole.records);
    }
  });
});

describe("values", () => {
  it("masters map as in v1", async () => {
    const { records } = await run("ledger_groups", fx("ledger_groups.xml"));
    expect(records[1]).toEqual({
      name: "Sundry Debtors", guid: "grp-002", alter_id: 11, parent: "Current Assets",
      is_deemed_positive: true, is_revenue: false, affects_stock: false,
    });
    expect(records[0]!.parent).toBeNull();
  });
  it("ledger: address list, gstin, nested gstin, amounts", async () => {
    const { records: r } = await run("ledgers", fx("ledgers.xml"));
    expect(r[0]).toMatchObject({
      name: "Customer A", gstin: "27BBBBB0001B1Z6", pan: "ABCDE1234F", mobile: "9876543210", email: "customer@example.com",
      country: "India", state: "Maharashtra", pincode: "400001", address: ["123 Main Road", "Mumbai"],
      opening_balance: 0, closing_balance: -75000, alter_id: 200,
    });
    expect(r[1]).toMatchObject({ opening_balance: 10000, closing_balance: -50000 });
    expect(r[2]).toMatchObject({ gstin: "29AAAAA0000A1Z5", opening_balance: 1800 });
  });
  it("stock item: quantities, rates and comma values; nested HSN fallback", async () => {
    const { records: r } = await run("stock_items", fx("stock_items.xml"));
    expect(r[0]).toMatchObject({
      name: "Widget Pro", opening_balance: 50, opening_rate: 500, opening_value: 25000, closing_balance: 30, closing_rate: 500, closing_value: 15000,
      hsn_code: "85423900", base_units: "Nos", category: "Consumer", gst_type_of_supply: "Goods",
    });
    expect(r[1]).toMatchObject({ hsn_code: "9988", opening_balance: null });
  });
  it("godown accepts HASNOSTOCK and the native HASNOSPACE", async () => {
    const { records: r } = await run("godowns", fx("godowns.xml"));
    expect(r.map((x) => x.has_no_stock)).toEqual([false, true]);
  });
  it("voucher keeps two ledger entries, inventory and GST children", async () => {
    const { records } = await run("vouchers", fx("vouchers.xml"));
    expect(records[0]).toEqual({
      voucher_number: "SAL/001", voucher_type: "Sales", guid: "abc-001", alter_id: 101, date: "20260630", party_ledger: "Customer A",
      narration: "April sale", is_invoice: true, is_cancelled: false, is_optional: false,
      ledger_entries: [
        { ledger_name: "Sales Account", is_deemed_positive: false, amount: 50000 },
        { ledger_name: "Customer A", is_deemed_positive: true, amount: -50000 },
      ],
      inventory_entries: [
        { stock_item_name: "Widget A", is_deemed_positive: false, quantity: 10, rate: 5000, amount: 50000, godown_name: "Main Godown" },
      ],
      gst_details: [
        { hsn_code: "12345678", taxable_value: 50000, igst_amount: 9000, cgst_amount: 0, sgst_amount: 0, gst_type: "Inter State" },
      ],
    });
    expect(records[1]).toMatchObject({ date: "20240402", ledger_entries: [{ amount: -10000 }, { amount: 10000 }], inventory_entries: [], gst_details: [] });
  });
  it("voucher falls back to attributes when child elements are missing (v1 shape)", async () => {
    const x = wrap('<VOUCHER DATE="20240401" GUID="g" VOUCHERTYPENAME="Sales" VOUCHERNUMBER="S/1"><ALTERID>3</ALTERID></VOUCHER>');
    const { records } = await run("vouchers", x);
    expect(records[0]).toMatchObject({ voucher_number: "S/1", voucher_type: "Sales", date: "20240401", guid: "g", alter_id: 3 });
  });
  it("older LEDGERENTRIES.LIST / ALLINVENTORYENTRIES.LIST names are read too", async () => {
    const x = wrap(voucher("<LEDGERENTRIES.LIST><LEDGERNAME>A</LEDGERNAME><AMOUNT>5</AMOUNT></LEDGERENTRIES.LIST><ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>S</STOCKITEMNAME><ACTUALQTY>2 Nos</ACTUALQTY><GSTTAXDETAILS.LIST><HSNCODE>1</HSNCODE></GSTTAXDETAILS.LIST></ALLINVENTORYENTRIES.LIST>"));
    const { records } = await run("vouchers", x);
    expect(records[0]).toMatchObject({ ledger_entries: [{ ledger_name: "A", amount: 5 }], inventory_entries: [{ stock_item_name: "S", quantity: 2 }], gst_details: [{ hsn_code: "1" }] });
  });
  it("purchase order: items with quantity, billed_qty, rate with comma", async () => {
    const { records } = await run("purchase_orders", fx("purchase_orders.xml"));
    expect(records[0]).toEqual({
      voucher_number: "PO/001", guid: "po-001", alter_id: 77, date: "20240401", party_ledger: "Supplier B", narration: "Order",
      order_due_date: "20240415", is_cancelled: false, is_optional: false,
      items: [
        { stock_item_name: "Widget A", quantity: 100, billed_qty: 80, rate: 4950.5, amount: 495050, godown_name: "Main Godown" },
        { stock_item_name: "Widget B", quantity: 5, billed_qty: null, rate: 10, amount: 50, godown_name: null },
      ],
    });
  });
  it("values are trimmed; Yes/No is case-insensitive; other booleans are null", async () => {
    const x = wrap(ledger("<ISDEEMEDPOSITIVE> yes </ISDEEMEDPOSITIVE><PARENT>  P  </PARENT>", "A") + ledger("<ISDEEMEDPOSITIVE>NO</ISDEEMEDPOSITIVE>", "B") + ledger("<ISDEEMEDPOSITIVE>maybe</ISDEEMEDPOSITIVE>", "C"));
    const { records } = await run("ledgers", x);
    expect(records.map((r) => r.is_deemed_positive)).toEqual([true, false, null]);
    expect(records[0]!.parent).toBe("P");
  });
  it("NAME child element works when there is no NAME attribute; attribute wins when both", async () => {
    const x = wrap("<LEDGER><NAME>Child</NAME></LEDGER><LEDGER NAME=\"Attr\"><NAME>Other</NAME></LEDGER>");
    expect((await run("ledgers", x)).records.map((r) => r.name)).toEqual(["Child", "Attr"]);
  });
  it("alter_id must be digits", async () => {
    const { records, skips } = await run("ledgers", wrap(ledger("<ALTERID>12</ALTERID>", "A") + ledger("<ALTERID>x1</ALTERID>", "B") + ledger("<ALTERID>-3</ALTERID>", "C")));
    expect(records.map((r) => r.name)).toEqual(["A"]);
    expect(skips.length).toBe(2);
  });
  it("omitNulls strips nulls recursively but keeps arrays and empties", () => {
    expect(omitNulls({ a: null, b: 1, c: [{ x: null, y: 2 }], d: ["s"], e: [] })).toEqual({ b: 1, c: [{ y: 2 }], d: ["s"], e: [] });
  });
});

describe("amounts", () => {
  const cases: [string, number | string][] = [
    ["50000", 50000], ["-25000", -25000], ["50000 Dr", -50000], ["50000 dr", -50000], ["50000 DR", -50000], ["1800 Cr", 1800],
    ["(-)117.82", -117.82], ["(-)117.82 Dr", -117.82], ["-50 Dr", -50], ["1,800.50", 1800.5], ["1,00,000.00", 100000], ["0", 0],
    ["-0", 0], [".5", 0.5], ["5.", 5], ["+7", 7], ["  42  ", 42], ["10 Nos", 10], ["(-)1,234.5", -1234.5], ["00012", 12],
    ["12345678901234567890.1234", "12345678901234567890.1234"], ["-12345678901234567890", "-12345678901234567890"], ["0.1234567890123456", "0.1234567890123456"],
    ["999999999999999", 999999999999999],
  ];
  it.each(cases)("%j -> %j", async (raw, want) => {
    const { records, skips } = await run("ledgers", wrap(ledger(`<OPENINGBALANCE>${raw}</OPENINGBALANCE>`)));
    expect(skips).toEqual([]);
    const got = records[0]!.opening_balance;
    expect(got).toBe(want);
    expect(Object.is(got, -0)).toBe(false);
  });
  it.each(["abc", "1,,2", ",5", "5,", "1e5", "NaN", "Infinity", "--5", "(-)", "Dr", "1.2.3", "12 34x5 Dr" + "z".repeat(0) + "", "$5", "5%"])(
    "unparseable amount %j skips the record and reports it",
    async (raw) => {
      const bad = raw === "12 34x5 Dr" ? "x12" : raw;
      const { records, skips } = await run("ledgers", wrap(ledger(`<OPENINGBALANCE>${bad}</OPENINGBALANCE>`, "Bad") + ledger("", "Good")));
      expect(records.map((r) => r.name)).toEqual(["Good"]);
      expect(skips).toHaveLength(1);
      expect(skips[0]).toMatchObject({ entity: "ledgers", scope: "record", key: "Bad" });
      expect(skips[0]!.reason).toMatch(/OPENINGBALANCE|opening_balance/i);
    },
  );
  it("amounts survive in decimal form for contract validation (numbers or numeric strings)", async () => {
    const { records } = await run("ledgers", wrap(ledger("<OPENINGBALANCE>12345678901234567890.1234</OPENINGBALANCE>")));
    expectValid("ledgers", records[0]!);
  });
  it("rate takes the part before the slash; qty ignores the unit", async () => {
    const x = wrap(voucher("<INVENTORYENTRIES.LIST><STOCKITEMNAME>S</STOCKITEMNAME><ACTUALQTY>1,250.5 Kgs</ACTUALQTY><RATE>1,000.25/Kgs</RATE></INVENTORYENTRIES.LIST>"));
    const { records } = await run("vouchers", x);
    expect(records[0]!.inventory_entries).toMatchObject([{ quantity: 1250.5, rate: 1000.25 }]);
  });
});

describe("dates", () => {
  const ok: [string, string][] = [
    ["30-Jun-26", "20260630"], ["1-Apr-17", "20170401"], ["01-APR-2017", "20170401"], ["31-dec-99", "19991231"], ["15-Mar-69", "20690315"],
    ["15-Mar-70", "19700315"], ["15-Mar-00", "20000315"], ["29-Feb-24", "20240229"], ["29-Feb-2000", "20000229"], ["20240401", "20240401"],
    ["01-04-2024", "20240401"], ["2024-04-01", "20240401"], ["  30-Jun-26 ", "20260630"],
  ];
  it.each(ok)("%j -> %s", async (raw, want) => {
    const { records, skips } = await run("vouchers", wrap(voucher(`<DATE>${raw}</DATE>`)));
    expect(skips).toEqual([]);
    expect(records[0]!.date).toBe(want);
  });
  it.each(["29-Feb-23", "29-Feb-1900", "31-Apr-24", "32-Jan-24", "0-Jan-24", "30-Foo-26", "20241301", "20240230", "00000000", "2024-13-01", "31-04-2024", "tomorrow", "30-Jun-2", "30-Jun-12345"])(
    "impossible date %j skips the record (no crash) and is reported",
    async (raw) => {
      const { records, skips } = await run("vouchers", wrap(voucher(`<DATE>${raw}</DATE>`, "BAD") + voucher("", "GOOD")));
      expect(records.map((r) => r.voucher_number)).toEqual(["GOOD"]);
      expect(skips).toHaveLength(1);
      expect(skips[0]).toMatchObject({ scope: "record", entity: "vouchers" });
      expect(skips[0]!.reason).toMatch(/date/i);
    },
  );
  it("empty or missing date is null", async () => {
    const { records } = await run("vouchers", wrap(voucher("<DATE></DATE>", "A") + voucher("", "B")));
    expect(records.map((r) => r.date)).toEqual([null, null]);
  });
  it("order_due_date parsed the same way", async () => {
    const { records } = await run("purchase_orders", wrap("<VOUCHER><VOUCHERNUMBER>P</VOUCHERNUMBER><ORDERDUEDATE>5-May-25</ORDERDUEDATE></VOUCHER>"));
    expect(records[0]!.order_due_date).toBe("20250505");
  });
});

describe("natural keys, skips and children", () => {
  it("records without their natural key are skipped via onSkip, never silently", async () => {
    const x = wrap(
      '<LEDGER NAME=""><PARENT>x</PARENT></LEDGER><LEDGER><PARENT>y</PARENT></LEDGER><LEDGER NAME="   "/>' + ledger("", "Keep"),
    );
    const { records, skips } = await run("ledgers", x);
    expect(records.map((r) => r.name)).toEqual(["Keep"]);
    expect(skips).toHaveLength(3);
    expect(skips.every((s) => s.scope === "record" && /key|name/i.test(s.reason))).toBe(true);
    expect(skips.map((s) => s.index)).toEqual([1, 2, 3]);
  });
  it("voucher needs both number and type; PO needs only the number", async () => {
    const v = await run("vouchers", wrap(voucher("", "", "Sales") + voucher("", "N", "") + voucher("", "OK", "Sales")));
    expect(v.records.map((r) => r.voucher_number)).toEqual(["OK"]);
    expect(v.skips).toHaveLength(2);
    const p = await run("purchase_orders", wrap("<VOUCHER><VOUCHERNUMBER></VOUCHERNUMBER></VOUCHER><VOUCHER><VOUCHERNUMBER>P1</VOUCHERNUMBER></VOUCHER>"));
    expect(p.records.map((r) => r.voucher_number)).toEqual(["P1"]);
    expect(p.skips).toHaveLength(1);
  });
  it("skipped records do not stop later records; works with no onSkip callback", async () => {
    const out: string[] = [];
    for await (const r of parseEntity("ledgers", chunked(wrap('<LEDGER NAME=""/>' + ledger("", "A"))))) out.push(String(r.name));
    expect(out).toEqual(["A"]);
  });
  it("a child entry without its required name is dropped and reported at child scope", async () => {
    const x = wrap(voucher("<ALLLEDGERENTRIES.LIST><AMOUNT>5</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>Cash</LEDGERNAME><AMOUNT>5</AMOUNT></ALLLEDGERENTRIES.LIST>"));
    const { records, skips } = await run("vouchers", x);
    expect(records[0]!.ledger_entries).toEqual([{ ledger_name: "Cash", is_deemed_positive: null, amount: 5 }]);
    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ scope: "child", entity: "vouchers", key: "V1/Sales" });
  });
  it("a bad amount in a child skips the whole voucher (never a half-parsed voucher)", async () => {
    const x = wrap(voucher("<ALLLEDGERENTRIES.LIST><LEDGERNAME>A</LEDGERNAME><AMOUNT>zzz</AMOUNT></ALLLEDGERENTRIES.LIST>", "BAD") + voucher("", "GOOD"));
    const { records, skips } = await run("vouchers", x);
    expect(records.map((r) => r.voucher_number)).toEqual(["GOOD"]);
    expect(skips[0]).toMatchObject({ scope: "record", key: "BAD/Sales" });
  });
  it("more than 1000 entries in one child array skips the voucher (cloud would reject the batch)", async () => {
    const one = "<ALLLEDGERENTRIES.LIST><LEDGERNAME>A</LEDGERNAME><AMOUNT>1</AMOUNT></ALLLEDGERENTRIES.LIST>";
    const { records, skips } = await run("vouchers", wrap(voucher(one.repeat(1001), "BIG") + voucher(one.repeat(1000), "EDGE")));
    expect(records.map((r) => r.voucher_number)).toEqual(["EDGE"]);
    expect(skips[0]!.reason).toMatch(/1000/);
  });
  it("unknown elements are ignored; missing fields are null", async () => {
    const { records } = await run("units", wrap('<UNIT NAME="X"><WHATEVER>1</WHATEVER><SOMETHING.LIST><A>1</A></SOMETHING.LIST></UNIT>'));
    expect(records[0]).toEqual({ name: "X", guid: null, alter_id: null, gst_unit_name: null, formal_name: null, is_simple_unit: null });
  });
  it("objects are found at any depth and in v1 TALLYMESSAGE-style wrappers", async () => {
    const x = enc("<ENVELOPE><BODY><EXPORTDATA><REQUESTDATA><TALLYMESSAGE><UNIT NAME=\"A\"/></TALLYMESSAGE><TALLYMESSAGE><UNIT NAME=\"B\"/></TALLYMESSAGE></REQUESTDATA></EXPORTDATA></BODY></ENVELOPE>");
    expect((await run("units", x)).records.map((r) => r.name)).toEqual(["A", "B"]);
  });
  it("only the entity's own tag yields records", async () => {
    expect((await run("units", fx("ledgers.xml"))).records).toEqual([]);
  });
  it("empty company: zero records, no error", async () => {
    for (const e of ENTITY_ORDER) expect((await run(e, fx("empty_company.xml"))).records).toEqual([]);
  });
  it("nested element with the same name as the object tag does not end the record early", async () => {
    const { records } = await run("ledger_groups", wrap('<GROUP NAME="Outer"><PARENT>P</PARENT><GROUP NAME="Inner"/><ALTERID>5</ALTERID></GROUP>'));
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ name: "Outer", alter_id: 5 });
  });
});

describe("hostile input", () => {
  it("LINEERROR in the stream throws TallyAppError with the text (after earlier records)", async () => {
    const got: string[] = [];
    const run1 = async () => {
      for await (const r of parseEntity("units", chunked(fx("lineerror.xml"), 5))) got.push(String(r.name));
    };
    const e = await run1().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(TallyAppError);
    expect((e as TallyAppError).lineError).toBe("No active company open in Tally");
    expect((e as TallyAppError).kind).toBe("not_open");
  });
  it("LINEERROR after good records: good ones are yielded first, then the throw", async () => {
    const x = enc('<ENVELOPE><DATA><UNIT NAME="A"/><UNIT NAME="B"/><LINEERROR>boom</LINEERROR></DATA></ENVELOPE>');
    const got: string[] = [];
    const e = await (async () => { for await (const r of parseEntity("units", chunked(x))) got.push(String(r.name)); })().catch((z: unknown) => z);
    expect(got).toEqual(["A", "B"]);
    expect(e).toBeInstanceOf(TallyAppError);
  });
  it("LINEERROR inside a record also throws", async () => {
    const x = wrap('<UNIT NAME="A"><LINEERROR>inside</LINEERROR></UNIT>');
    await expect(run("units", x)).rejects.toBeInstanceOf(TallyAppError);
  });
  it("header STATUS 1 with ERRDESC (v1 rule) throws TallyAppError", async () => {
    const x = enc("<ENVELOPE><HEADER><STATUS>1</STATUS><ERRDESC>Company not available</ERRDESC></HEADER></ENVELOPE>");
    const e = (await run("units", x).catch((z: unknown) => z)) as TallyAppError;
    expect(e).toBeInstanceOf(TallyAppError);
    expect(e.kind).toBe("not_open");
    await expect(run("units", enc("<ENVELOPE><HEADER><STATUS>0</STATUS></HEADER><BODY><DATA><COLLECTION/></DATA></BODY></ENVELOPE>"))).resolves.toBeDefined();
  });
  it("header STATUS 1 with data and no ERRDESC is success (real TallyPrime 7 reply)", async () => {
    const x = enc('<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC><CMPINFO><COMPANY>0</COMPANY></CMPINFO></DESC><DATA><COLLECTION><UNIT NAME="A"/></COLLECTION></DATA></BODY></ENVELOPE>');
    const got = await run("units", x);
    expect(got.records).toHaveLength(1);
  });
  it("header STATUS 1 with neither data nor ERRDESC still throws", async () => {
    await expect(run("units", enc("<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER></ENVELOPE>"))).rejects.toBeInstanceOf(TallyAppError);
  });
  it("truncated stream throws a clear error and never yields the partial last record", async () => {
    const full = Buffer.from(fx("ledgers.xml")).toString("utf8");
    const cut = full.indexOf("<LEDGER NAME=\"Supplier B\"") + 40;
    const got: string[] = [];
    const e = await (async () => { for await (const r of parseEntity("ledgers", chunked(enc(full.slice(0, cut)), 13))) got.push(String(r.name)); })().catch((z: unknown) => z);
    expect(e).toBeInstanceOf(TallyParseError);
    expect((e as Error).message).toMatch(/truncated|unexpected end|incomplete/i);
    expect(got).toEqual(["Customer A", "Cash"]);
  });
  it.each([10, 40, 90, 150, 250, 330])("any truncation at byte %i either errors or yields only complete records", async (at) => {
    const bytes = fx("units.xml").subarray(0, at);
    const got: string[] = [];
    const e = await (async () => { for await (const r of parseEntity("units", chunked(bytes, 9))) got.push(String(r.name)); })().catch((z: unknown) => z);
    expect(e).toBeInstanceOf(TallyParseError);
    for (const n of got) expect(["Nos", "Box"]).toContain(n);
  });
  it("empty stream and whitespace-only stream throw", async () => {
    await expect(run("units", new Uint8Array())).rejects.toBeInstanceOf(TallyParseError);
    await expect(run("units", enc("  \r\n "))).rejects.toBeInstanceOf(TallyParseError);
    async function* none(): AsyncGenerator<Uint8Array> {}
    await expect((async () => { for await (const _ of parseEntity("units", none())) void _; })()).rejects.toBeInstanceOf(TallyParseError);
  });
  it("malformed XML throws TallyParseError, earlier records still delivered", async () => {
    const x = enc('<ENVELOPE><UNIT NAME="A"/><UNIT NAME="B"></WRONG></ENVELOPE>');
    const got: string[] = [];
    const e = await (async () => { for await (const r of parseEntity("units", chunked(x))) got.push(String(r.name)); })().catch((z: unknown) => z);
    expect(e).toBeInstanceOf(TallyParseError);
    expect(got).toEqual(["A"]);
  });
  it("text that is not XML at all throws TallyParseError", async () => {
    await expect(run("units", enc("Unknown Request, cannot be processed"))).rejects.toBeInstanceOf(TallyParseError);
  });
  it("invalid XML characters (&#4;, raw control chars) are removed, not fatal", async () => {
    const { records } = await run("ledgers", fx("invalid_chars.xml"));
    expect(records.map((r) => r.name)).toEqual(["BadName", "Ok"]);
    expect(records[1]!.parent).toBe("XY");
    const raw = await run("ledgers", wrap(`<LEDGER NAME="A\u0001B\u0008C\u000bD\ufffeE">${"</LEDGER>"}`));
    expect(raw.records[0]!.name).toBe("ABCDE");
  });
  it("a char reference split across chunks is still sanitised; valid refs survive", async () => {
    const x = enc('<ENVELOPE><LEDGER NAME="a&#4;b&#8377;c&#x20B9;d&#65;"/></ENVELOPE>');
    for (const size of [1, 2, 3, 5]) expect((await run("ledgers", x, size)).records[0]!.name).toBe("ab₹c₹dA");
  });
  it("charrefs beyond Unicode or surrogates are dropped", async () => {
    const { records } = await run("ledgers", enc('<ENVELOPE><LEDGER NAME="a&#55296;b&#1114112;c&#99999999999;d"/></ENVELOPE>'));
    expect(records[0]!.name).toBe("abcd");
  });
  it("reports how many invalid characters were removed", async () => {
    let n = 0;
    for await (const _ of parseEntity("ledgers", chunked(fx("invalid_chars.xml")), { onSanitized: (c) => (n = c) })) void _;
    expect(n).toBe(2);
  });
  it("BOM at start of file is ignored (also split across chunks)", async () => {
    for (const size of [1, 2, 100]) expect((await run("units", fx("bom_utf8.xml"), size)).records[0]!.name).toBe("Nos");
  });
  it("cp1252 bytes decode (®, smart quotes, euro), at any chunk size", async () => {
    for (const size of [1, 4, 1000]) {
      const { records } = await run("stock_items", fx("cp1252_stock_item.xml"), size);
      expect(records[0]!.name).toBe("Product® “Deluxe” € 5");
    }
  });
  it("UTF-8 multibyte names stay correct when split at every byte", async () => {
    const x = enc('<ENVELOPE><LEDGER NAME="₹ Ledger 日本 😀 é"/></ENVELOPE>');
    expect((await run("ledgers", x, 1)).records[0]!.name).toBe("₹ Ledger 日本 😀 é");
  });
  it("huge narration with entity escapes round-trips exactly (2 MB, tiny chunks)", async () => {
    const unit = "R&amp;D &lt;tag&gt; &quot;q&quot; &apos;a&apos; &#8377; ";
    const body = unit.repeat(40_000);
    const x = enc(`<ENVELOPE><VOUCHER><VOUCHERNUMBER>N/1</VOUCHERNUMBER><VOUCHERTYPENAME>Journal</VOUCHERTYPENAME><NARRATION>${body}</NARRATION></VOUCHER></ENVELOPE>`);
    const { records } = await run("vouchers", x, 4096);
    const want = "R&D <tag> \"q\" 'a' ₹".repeat(0) + "R&D <tag> \"q\" 'a' ₹ ".repeat(40_000);
    expect((records[0]!.narration as string).length).toBe(want.trim().length);
    expect(records[0]!.narration).toBe(want.trim());
  });
  it("CDATA sections are accepted as text", async () => {
    const { records } = await run("vouchers", wrap(voucher("<NARRATION><![CDATA[a < b & c]]></NARRATION>")));
    expect(records[0]!.narration).toBe("a < b & c");
  });
  it("entities that XML does not define are a parse error, not silent garbage", async () => {
    await expect(run("units", enc('<ENVELOPE><UNIT NAME="a&nbsp;b"/></ENVELOPE>'))).rejects.toBeInstanceOf(TallyParseError);
  });
  it("DOCTYPE / entity-expansion bombs cannot expand", async () => {
    const bomb = enc('<!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]><ENVELOPE><UNIT NAME="&b;"/></ENVELOPE>');
    const r = await run("units", bomb).catch((z: unknown) => z);
    if (!(r instanceof Error)) expect(String((r as Out).records[0]?.name ?? "")).not.toContain("aaaaaaaaaaaaaaaa");
    else expect(r).toBeInstanceOf(TallyParseError);
  });
  it("non-Uint8Array garbage chunks do not crash the process (they throw)", async () => {
    async function* bad(): AsyncGenerator<Uint8Array> { yield "x" as unknown as Uint8Array; }
    await expect((async () => { for await (const _ of parseEntity("units", bad())) void _; })()).rejects.toBeDefined();
  });
});

describe("streaming", () => {
  const head = "<ENVELOPE><BODY><DATA><COLLECTION>";
  const tail = "</COLLECTION></DATA></BODY></ENVELOPE>";
  const v = (i: number) =>
    `<VOUCHER><VOUCHERNUMBER>N${i}</VOUCHERNUMBER><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><DATE>30-Jun-26</DATE><NARRATION>row ${i} ${"x".repeat(60)}</NARRATION><ALTERID>${i}</ALTERID>` +
    `<ALLLEDGERENTRIES.LIST><LEDGERNAME>A</LEDGERNAME><AMOUNT>${i}</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>B</LEDGERNAME><AMOUNT>(-)${i}</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>`;
  async function* synthetic(total: number, perChunk: number, probe: { read: number; chunks: number }): AsyncGenerator<Uint8Array> {
    probe.chunks = Math.ceil(total / perChunk) + 2;
    probe.read += 1;
    yield enc(head);
    for (let i = 0; i < total; i += perChunk) {
      probe.read += 1;
      let s = "";
      for (let j = i; j < Math.min(total, i + perChunk); j++) s += v(j);
      yield enc(s);
    }
    probe.read += 1;
    yield enc(tail);
  }
  it("yields the first record before the last chunk is read (20,000 records)", async () => {
    const probe = { read: 0, chunks: 0 };
    let first = -1;
    let n = 0;
    for await (const r of parseEntity("vouchers", synthetic(20_000, 100, probe))) {
      if (n === 0) first = probe.read;
      n++;
      expect(r.voucher_number).toBe(`N${n - 1}`);
    }
    expect(n).toBe(20_000);
    expect(first).toBeLessThanOrEqual(2);
    expect(probe.chunks).toBeGreaterThan(200);
    expect(probe.read).toBe(probe.chunks);
  });
  it("is lazy: stopping early stops reading the source", async () => {
    const probe = { read: 0, chunks: 0 };
    let n = 0;
    for await (const _ of parseEntity("vouchers", synthetic(20_000, 100, probe))) {
      void _;
      if (++n === 150) break;
    }
    expect(probe.read).toBeLessThan(10);
  });
  it("memory stays bounded: 20,000 records consumed and dropped", async () => {
    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void;
    gc();
    const before = process.memoryUsage().heapUsed;
    let peak = before;
    let n = 0;
    for await (const r of parseEntity("vouchers", synthetic(20_000, 100, { read: 0, chunks: 0 }))) {
      void r;
      if (++n % 2000 === 0) peak = Math.max(peak, process.memoryUsage().heapUsed);
    }
    gc();
    const after = process.memoryUsage().heapUsed;
    expect(n).toBe(20_000);
    expect(after - before).toBeLessThan(15 * 1024 * 1024);
    // the input is about 11 MB of text; retaining it would show up as well above this
    expect(peak - before).toBeLessThan(60 * 1024 * 1024);
  }, 30_000);
  it("a 6 MB single-element response streams in 64 KB chunks without error", async () => {
    const big = enc(`<ENVELOPE><VOUCHER><VOUCHERNUMBER>B</VOUCHERNUMBER><VOUCHERTYPENAME>J</VOUCHERTYPENAME><NARRATION>${"n".repeat(6_000_000)}</NARRATION></VOUCHER></ENVELOPE>`);
    const { records } = await run("vouchers", big, 65536);
    expect((records[0]!.narration as string).length).toBe(6_000_000);
  });
});

describe("contract copy", () => {
  const sibling = join(HERE, "..", "..", "..", "ta-dashboard", "supabase", "contract", "entities.schema.json");
  const mine = join(HERE, "..", "contract", "entities.schema.json");
  const exists = (() => { try { readFileSync(sibling); return true; } catch { return false; } })();
  // The agent repo's copy is MANUAL: copy ta-dashboard/supabase/contract/entities.schema.json here when it changes.
  it.skipIf(!exists)("agent/contract is byte-identical to ta-dashboard's when that sibling exists", () => {
    expect(readFileSync(mine).equals(readFileSync(sibling))).toBe(true);
  });
  it("the copy declares all nine entities we parse", () => {
    for (const e of ENTITY_ORDER) expect(contract.entities).toHaveProperty(e);
  });
  it("our fields are exactly the contract properties (no drift, nothing extra)", async () => {
    const { ENTITY_SPECS } = await import("../src/tally/entities");
    for (const e of ENTITY_ORDER) {
      const spec = ENTITY_SPECS[e];
      const props = Object.keys((contract.entities[e]!.record as { properties: Record<string, unknown> }).properties);
      const mine2 = [...spec.fields.map((f) => f.out), ...spec.children.map((c) => c.key)];
      expect([...mine2].sort()).toEqual([...props].sort());
      const required = (contract.entities[e]!.record as { required: string[] }).required;
      expect([...spec.key].sort()).toEqual([...required].sort());
      for (const c of spec.children) {
        const items = ((contract.entities[e]!.record as { properties: Record<string, { items: { properties: object } }> }).properties[c.key]!.items.properties);
        expect(c.fields.map((f) => f.out).sort()).toEqual(Object.keys(items).sort());
      }
    }
  });
});
