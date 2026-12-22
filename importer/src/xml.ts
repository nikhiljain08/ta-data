import type { Ledger, Voucher } from "./types";
import { escapeXml, money } from "./values";
import { partyOf } from "./plan";

const tag = (name: string, value: string | undefined): string => (value ? `<${name}>${escapeXml(value)}</${name}>` : "");

const envelope = (company: string, report: "All Masters" | "Vouchers", message: string): string =>
  "<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA>" +
  `<REQUESTDESC><REPORTNAME>${report}</REPORTNAME><STATICVARIABLES>${tag("SVCURRENTCOMPANY", company)}</STATICVARIABLES></REQUESTDESC>` +
  `<REQUESTDATA><TALLYMESSAGE xmlns:UDF="TallyUDF">${message}</TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;

export function ledgerXml(company: string, l: Ledger): string {
  return envelope(company, "All Masters",
    `<LEDGER NAME="${escapeXml(l.name)}" ACTION="Create">` + tag("NAME", l.name) + tag("PARENT", l.group) +
    (l.openingPaise ? tag("OPENINGBALANCE", money(l.openingPaise)) : "") + tag("PARTYGSTIN", l.gstin) + tag("GSTREGISTRATIONTYPE", l.gstType) +
    (l.address ? `<ADDRESS.LIST TYPE="String">${tag("ADDRESS", l.address)}</ADDRESS.LIST>` : "") + tag("LEDSTATENAME", l.state) + "</LEDGER>");
}

export function voucherXml(company: string, v: Voucher): string {
  const lines = v.lines.map((l) =>
    `<ALLLEDGERENTRIES.LIST>${tag("LEDGERNAME", l.ledger)}<ISDEEMEDPOSITIVE>${l.debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE>` +
    `<AMOUNT>${money(l.debit ? -l.paise : l.paise)}</AMOUNT></ALLLEDGERENTRIES.LIST>`).join("");
  return envelope(company, "Vouchers",
    `<VOUCHER VCHTYPE="${v.type}" ACTION="Create" OBJVIEW="Accounting Voucher View">` + tag("DATE", v.date) + tag("VOUCHERTYPENAME", v.type) +
    tag(v.type === "Purchase" ? "REFERENCE" : "VOUCHERNUMBER", v.number) + tag("PARTYLEDGERNAME", partyOf(v)) + tag("NARRATION", v.narration) +
    "<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW><ISINVOICE>No</ISINVOICE>" + lines + "</VOUCHER>");
}

const unescape = (s: string): string =>
  s.replace(/&(apos|quot|lt|gt|amp);/g, (_, e: "apos" | "quot" | "lt" | "gt" | "amp") => ({ apos: "'", quot: '"', lt: "<", gt: ">", amp: "&" })[e]);

/** Success only when Tally says it created exactly one record and reports no problem. */
export function parseReply(xml: string): { ok: true } | { ok: false; reason: string } {
  const count = (name: string) => Number(new RegExp(`<${name}>\\s*(\\d+)\\s*</${name}>`, "i").exec(xml)?.[1] ?? 0);
  const line = /<LINEERROR>([\s\S]*?)<\/LINEERROR>/i.exec(xml)?.[1];
  if (line) return { ok: false, reason: unescape(line.trim()) };
  if (count("ALTERED") > 0) return { ok: false, reason: "Tally changed an existing record. Check it." };
  if (count("CREATED") === 1 && count("ERRORS") === 0 && count("EXCEPTIONS") === 0) return { ok: true };
  return { ok: false, reason: "Tally did not create the record" };
}
