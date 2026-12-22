import { SaxesParser } from "saxes";
import type { Tally, TallyState, TallyVoucher } from "./types";
import { escapeXml, norm, toPaise } from "./values";

interface Node { name: string; attrs: Record<string, string>; text: string; children: Node[] }

function parse(xml: string): Node {
  const root: Node = { name: "", attrs: {}, text: "", children: [] };
  const stack = [root];
  const p = new SaxesParser();
  p.on("opentag", (t) => {
    const n: Node = { name: t.name.toUpperCase(), attrs: t.attributes as Record<string, string>, text: "", children: [] };
    stack.at(-1)!.children.push(n);
    stack.push(n);
  });
  p.on("text", (s) => (stack.at(-1)!.text += s));
  p.on("closetag", () => void stack.pop());
  // Tally writes control characters such as &#4; which XML does not allow.
  p.write(xml.replace(/&#(?:x0*[0-8bcef]|x0*1[0-9a-f]|0*(?:[0-8]|1[124-9]|2\d|3[01]));/gi, "")).close();
  return root;
}

const all = (n: Node, name: string): Node[] => n.children.flatMap((c) => (c.name === name ? [c] : all(c, name)));
const value = (n: Node, name: string): string => n.children.find((c) => c.name === name)?.text.trim() ?? "";
const nameOf = (n: Node): string => n.attrs.NAME ?? value(n, "NAME");

async function collection(t: Tally, id: string, type: string, methods: string, company?: string, dates = "", fetch = ""): Promise<Node> {
  const xml = await t.post(
    `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>${id}</ID></HEADER><BODY><DESC>` +
    `<STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>${company === undefined ? "" : `<SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY>`}${dates}</STATICVARIABLES>` +
    `<TDL><TDLMESSAGE><COLLECTION NAME="${id}" ISMODIFY="No" ISINITIALIZE="Yes"><TYPE>${type}</TYPE>${fetch && `<FETCH>${fetch}</FETCH>`}<NATIVEMETHOD>${methods}</NATIVEMETHOD></COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`);
  const error = /<LINEERROR>([\s\S]*?)<\/LINEERROR>/i.exec(xml)?.[1];
  if (error) throw new Error(error.replace(/&apos;/g, "'").trim());
  const root = parse(xml);
  if (all(root, "COLLECTION").length === 0) throw new Error("Tally sent an unexpected reply");
  return root;
}

/** True when Tally does not keep the number typed in: then "same number" means nothing. */
function isAutomatic(method: string): boolean {
  const m = method.toLowerCase();
  return m !== "" && m !== "manual" && !m.includes("manual override");
}

export async function listCompanies(t: Tally): Promise<string[]> {
  return all(await collection(t, "TICompanies", "Company", "Name"), "COMPANY").map(nameOf).filter(Boolean);
}

/** Never asks for balances: that crashes TallyPrime 7 (D64). Dates are YYYYMMDD. */
export async function readState(t: Tally, company: string, fromDate: string, toDate: string): Promise<TallyState> {
  const groups = all(await collection(t, "TIGroups", "Group", "Name", company), "GROUP").map(nameOf);
  const ledgers = all(await collection(t, "TILedgers", "Ledger", "Name, LanguageName", company, "", "LanguageName"), "LEDGER");
  const mainNames: Record<string, string> = {};
  const ledgerNames = ledgers.flatMap((l) => {
    const names = [nameOf(l), ...all(l, "NAME").map((n) => n.text.trim())].filter(Boolean);
    for (const n of names) mainNames[norm(n)] = nameOf(l);
    return names;
  });
  const types = all(await collection(t, "TIVoucherTypes", "VoucherType", "Name, NumberingMethod", company), "VOUCHERTYPE");
  const voucherTypes = types.map((v) => ({ name: nameOf(v), automatic: isAutomatic(value(v, "NUMBERINGMETHOD")) }));
  const found = await collection(t, "TIVouchers", "Voucher", "Date, VoucherTypeName, VoucherNumber, Reference, PartyLedgerName, IsCancelled",
    company, `<SVFROMDATE>${fromDate}</SVFROMDATE><SVTODATE>${toDate}</SVTODATE>`, "AllLedgerEntries.Amount");
  const records = all(found, "VOUCHER");
  const vouchers: TallyVoucher[] = records.map((v) => ({
    date: value(v, "DATE"), type: value(v, "VOUCHERTYPENAME"), number: value(v, "VOUCHERNUMBER"), reference: value(v, "REFERENCE"),
    party: value(v, "PARTYLEDGERNAME"),
    paise: [...all(v, "ALLLEDGERENTRIES.LIST"), ...all(v, "LEDGERENTRIES.LIST")]
      .map((e) => toPaise(value(e, "AMOUNT")) ?? 0).reduce((s, p) => (p < 0 ? s - p : s), 0),
  }));
  // If Tally ignores the amount request, the duplicate warning would silently stop working.
  const money = records.map((v, i) => ({ v, paise: vouchers[i]!.paise })).filter((x) =>
    /^(sales|purchase|payment|receipt)$/i.test(value(x.v, "VOUCHERTYPENAME")) && value(x.v, "ISCANCELLED").toLowerCase() !== "yes");
  if (money.length && money.every((x) => x.paise === 0)) throw new Error("Tally did not send voucher amounts, so duplicates cannot be checked");
  return { company, groups, mainNames, ledgerNames: [...new Set(ledgerNames)], voucherTypes, vouchers };
}
