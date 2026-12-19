import { parseAmount } from "./values";

const ENTRY = /<DSPACCNAME>\s*<DSPDISPNAME>([\s\S]*?)<\/DSPDISPNAME>\s*<\/DSPACCNAME>\s*<DSPACCINFO>([\s\S]*?)<\/DSPACCINFO>/g;
const unescapeXml = (s: string): string =>
  s.replace(/&(lt|gt|quot|apos|amp|#(\d+)|#x([0-9a-fA-F]+));/g, (_m, n: string, dec?: string, hex?: string) =>
    dec !== undefined ? String.fromCodePoint(Number(dec)) : hex !== undefined ? String.fromCodePoint(parseInt(hex, 16)) : ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[n] as string),
  );
const tagText = (s: string, tag: string): string => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(s)?.[1]?.trim() ?? "";

/**
 * Tally's own "Group Summary" report: one row per ledger (and per sub-group) in the group, with the closing balance as of
 * the report's end date. Debit is negative, credit positive, like every other amount from Tally. A ledger with a zero
 * balance is not listed, so a missing name means 0. Sub-group rows are returned too; callers look names up by ledger.
 */
export function parseGroupSummary(text: string): Map<string, number | string> {
  const out = new Map<string, number | string>();
  for (const m of text.matchAll(ENTRY)) {
    const name = unescapeXml((m[1] as string).trim());
    const info = m[2] as string;
    const dr = tagText(info, "DSPCLDRAMTA");
    const cr = tagText(info, "DSPCLCRAMTA");
    out.set(name, dr !== "" ? parseAmount(dr) : cr !== "" ? parseAmount(cr) : 0);
  }
  return out;
}

const STOCK_ENTRY = /<DSPACCNAME>\s*<DSPDISPNAME>([\s\S]*?)<\/DSPDISPNAME>\s*<\/DSPACCNAME>\s*<DSPSTKINFO>\s*<DSPSTKCL>([\s\S]*?)<\/DSPSTKCL>/g;

export interface StockClosing {
  /** Quantity without its unit, e.g. "4.00". */
  quantity: string;
  /** Stock value as a positive amount (Tally exports stock as a debit, which is negative). */
  value: string;
  /** value / quantity, "0" when there is no quantity. */
  rate: string;
}

const flip = (n: number | string): string => {
  const t = String(n);
  return t.startsWith("-") ? t.slice(1) : t === "0" ? "0" : `-${t}`;
};

/**
 * Tally's own "Stock Summary" report: one row per stock group and item with closing quantity and value. An item
 * that is not listed has no stock, so a missing name means 0. The rate is derived (value / quantity) because the
 * report leaves it blank.
 */
export function parseStockSummary(text: string): Map<string, StockClosing> {
  const out = new Map<string, StockClosing>();
  for (const m of text.matchAll(STOCK_ENTRY)) {
    const name = unescapeXml((m[1] as string).trim());
    const cl = m[2] as string;
    const q = tagText(cl, "DSPCLQTY");
    const a = tagText(cl, "DSPCLAMTA");
    const qty = q === "" ? "0" : String(parseAmount(q));
    const value = a === "" ? "0" : flip(parseAmount(a));
    const nq = Number(qty);
    const rate = nq === 0 || !Number.isFinite(nq) ? "0" : (Number(value) / nq).toFixed(4);
    out.set(name, { quantity: qty, value, rate });
  }
  return out;
}
