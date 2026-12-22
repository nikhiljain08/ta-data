import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { escapeXml, money } from "../../src/import/values";

export interface FakeOptions {
  companies?: string[];
  groups?: string[];
  ledgers?: { name: string; aliases?: string[] }[];
  voucherTypes?: { name: string; automatic?: boolean; method?: string }[];
  vouchers?: { date: string; type: string; number: string; reference?: string; party: string; paise: number; noAmounts?: boolean }[];
  /** Reply to an import. "hang" never answers. Default: one record created. */
  onImport?: (xml: string) => string | "hang";
  hangExports?: boolean;
}
export const CREATED = "<RESPONSE><CREATED>1</CREATED><ERRORS>0</ERRORS></RESPONSE>";
const t = (n: string, v: string) => `<${n}>${escapeXml(v)}</${n}>`;
const data = (body: string) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DATA><COLLECTION>${body}</COLLECTION></DATA></BODY></ENVELOPE>`;

export async function startFakeTally(o: FakeOptions = {}): Promise<{ port: number; requests: string[]; options: FakeOptions; close(): Promise<void> }> {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    let xml = "";
    req.on("data", (c) => (xml += c));
    req.on("end", () => {
      requests.push(xml);
      if (xml.includes("<TALLYREQUEST>Import Data")) {
        const r = o.onImport?.(xml) ?? CREATED;
        return void (r !== "hang" && res.end(r));
      }
      if (o.hangExports) return;
      const companies = o.companies ?? ["Demo"];
      const company = /<SVCURRENTCOMPANY>([^<]*)</.exec(xml)?.[1];
      if (company !== undefined && !companies.map(escapeXml).includes(company)) return void res.end("<RESPONSE><LINEERROR>Could not set &apos;SVCurrentCompany&apos;</LINEERROR></RESPONSE>");
      const id = /<ID>([^<]*)<\/ID>/.exec(xml)?.[1];
      const body =
        id === "TICompanies" ? companies.map((n) => `<COMPANY NAME="${escapeXml(n)}"/>`)
        : id === "TIGroups" ? (o.groups ?? ["Sundry Debtors", "Sundry Creditors", "Sales Accounts", "Purchase Accounts", "Indirect Expenses", "Duties &amp; Taxes"].map((g) => g.replace("&amp;", "&"))).map((n) => `<GROUP NAME="${escapeXml(n)}"/>`)
        : id === "TILedgers" ? (o.ledgers ?? [{ name: "Cash" }]).map((l) => `<LEDGER NAME="${escapeXml(l.name)}"><LANGUAGENAME.LIST><NAME.LIST>${[l.name, ...(l.aliases ?? [])].map((n) => t("NAME", n)).join("")}</NAME.LIST></LANGUAGENAME.LIST></LEDGER>`)
        : id === "TIVoucherTypes" ? (o.voucherTypes ?? ["Sales", "Purchase", "Payment", "Receipt"].map((name) => ({ name }))).map((v) => `<VOUCHERTYPE NAME="${v.name}">${t("NUMBERINGMETHOD", "method" in v && v.method ? String(v.method) : "automatic" in v && v.automatic ? "Automatic" : "Manual")}</VOUCHERTYPE>`)
        : (o.vouchers ?? []).map((v) => `<VOUCHER>${t("DATE", v.date)}${t("VOUCHERTYPENAME", v.type)}${t("VOUCHERNUMBER", v.number)}${t("REFERENCE", v.reference ?? "")}${t("PARTYLEDGERNAME", v.party)}${v.noAmounts ? "" : `<ALLLEDGERENTRIES.LIST>${t("AMOUNT", money(-v.paise))}</ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST>${t("AMOUNT", money(v.paise))}</ALLLEDGERENTRIES.LIST>`}</VOUCHER>`);
      res.end(data(body.join("")));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return {
    port: (server.address() as AddressInfo).port, requests, options: o,
    close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}
