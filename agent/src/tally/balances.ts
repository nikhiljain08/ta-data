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
