import { createHash } from "node:crypto";
import type { Read } from "./excel";
import type { Item, Ledger, Plan, RowError, TallyState, Voucher } from "./types";
import { money, norm } from "./values";

const hash = (parts: unknown[]): string => createHash("sha256").update(JSON.stringify(parts)).digest("hex");

export const ledgerKey = (company: string, l: Ledger): string => hash(["ledger", company, norm(l.name)]);

export function voucherKey(company: string, v: Voucher, nth: number): string {
  const lines = v.lines.map((l) => `${norm(l.ledger)}:${l.paise}:${l.debit ? "Dr" : "Cr"}`).sort();
  return hash(["voucher", company, v.type, v.date, v.number ?? "", lines, nth]);
}

/** Sales and Payment: the one debit line. Purchase and Receipt: the one credit line. "" when not exactly one. */
export function partyOf(v: Voucher): string {
  const side = v.type === "Sales" || v.type === "Payment";
  const lines = v.lines.filter((l) => l.debit === side);
  return lines.length === 1 ? lines[0]!.ledger : "";
}

export const total = (v: Voucher): number => v.lines.reduce((s, l) => s + (l.debit ? l.paise : 0), 0);

/** April to March, named by its first year. */
export const financialYear = (date: string): number => Number(date.slice(0, 4)) - (Number(date.slice(4, 6)) < 4 ? 1 : 0);

const VOUCHER_LETTER: Record<string, string> = { Ref: "A", Type: "C", Number: "D", Ledger: "E", Debit: "F" };
const LEDGER_LETTER: Record<string, string> = { Name: "A", Group: "B" };

/** Every ledger name as Tally or the sheet spells the main one, so an alias cannot hide a duplicate. */
function canonical(input: Read, state: TallyState): Voucher[] {
  const names = new Map(input.ledgers.map((l) => [norm(l.name), l.name]));
  for (const [alias, main] of Object.entries(state.mainNames ?? {})) names.set(alias, main);
  const main = (n: string) => names.get(norm(n)) ?? n;
  state.vouchers = state.vouchers.map((t) => ({ ...t, party: t.party && main(t.party) }));
  return input.vouchers.map((v) => ({ ...v, lines: v.lines.map((l) => ({ ...l, ledger: main(l.ledger) })) }));
}

export function buildPlan(input: Read, tally: TallyState, done: Set<string>, sendAnyway: Set<string>, unknown: Set<string>): Plan {
  const state = { ...tally };
  const vouchers = canonical(input, state);
  const errors: RowError[] = [...input.errors];
  const items: Item[] = [];
  const fail = (sheet: RowError["sheet"], row: number, column: string, message: string) =>
    errors.push({ sheet, row, column, cell: `${(sheet === "Ledgers" ? LEDGER_LETTER : VOUCHER_LETTER)[column]}${row}`, message });

  const groups = new Set(state.groups.map(norm));
  const inTally = new Set(state.ledgerNames.map(norm));
  const known = new Set(inTally);
  const seen = new Set<string>();
  for (const l of input.ledgers) {
    const name = norm(l.name);
    if (!name) continue;
    if (seen.has(name)) fail("Ledgers", l.row, "Name", `"${l.name}" is in the sheet twice`);
    seen.add(name);
    known.add(name);
    if (l.group && !groups.has(norm(l.group))) fail("Ledgers", l.row, "Group", `Group "${l.group}" is not in Tally`);
    const key = ledgerKey(state.company, l);
    const reason = unknown.has(key) ? "Unknown: check Tally first" : inTally.has(name) ? "Already in Tally" : "";
    items.push({ key, kind: "ledger", record: l, status: reason ? "skip" : "new", ...(reason && { reason }) });
  }

  const automatic = new Set(state.voucherTypes.filter((t) => t.automatic).map((t) => norm(t.name)));
  const nth = new Map<string, number>();
  const numbers = new Set<string>();
  for (const v of vouchers) {
    // Purchase numbers are the supplier's, so they repeat only per supplier.
    if (v.number && (v.type === "Purchase" || !automatic.has(norm(v.type)))) {
      const id = JSON.stringify([v.type, financialYear(v.date), norm(v.number), v.type === "Purchase" ? norm(partyOf(v)) : ""]);
      if (numbers.has(id)) fail("Vouchers", v.row, "Number", `${v.type} number "${v.number}" is in the file twice`);
      numbers.add(id);
    }
    const dr = total(v);
    const cr = v.lines.reduce((s, l) => s + (l.debit ? 0 : l.paise), 0);
    for (const l of v.lines) if (l.ledger && !known.has(norm(l.ledger))) fail("Vouchers", l.row, "Ledger", `Ledger "${l.ledger}" is not in Tally or the Ledgers sheet`);
    if (v.lines.length < 2) fail("Vouchers", v.row, "Ref", `Voucher ${v.ref} needs at least 2 lines`);
    else if (dr !== cr) fail("Vouchers", v.row, "Debit", `Voucher ${v.ref}: debit ${money(dr)}, credit ${money(cr)}`);
    else if ((v.type === "Sales" || v.type === "Purchase") && !partyOf(v)) {
      fail("Vouchers", v.row, "Type", `${v.type} ${v.ref} needs exactly one ${v.type === "Sales" ? "debit" : "credit"} line (the party)`);
    }

    const base = voucherKey(state.company, v, 0);
    const n = (nth.get(base) ?? 0) + 1;
    nth.set(base, n);
    const key = voucherKey(state.company, v, n);
    const party = norm(partyOf(v));
    const sameType = state.vouchers.filter((t) => norm(t.type) === norm(v.type));
    const sameNumber = sameType.some((t) => {
      if (!v.number || financialYear(t.date) !== financialYear(v.date)) return false;
      if (v.type === "Purchase") return norm(t.reference) === norm(v.number) && norm(t.party) === party;
      return !automatic.has(norm(v.type)) && norm(t.number) === norm(v.number);
    });
    let item: Item = { key, kind: "voucher", record: v, status: "new" };
    if (unknown.has(key)) item = { ...item, status: "skip", reason: "Unknown: check Tally first" };
    else if (!sendAnyway.has(key) && done.has(key)) item = { ...item, status: "skip", reason: "Already sent" };
    else if (!sendAnyway.has(key) && sameNumber) item = { ...item, status: "skip", reason: "Already in Tally" };
    else if (sameType.some((t) => t.date === v.date && norm(t.party) === party && t.paise === dr)) {
      item = { ...item, status: "warn", reason: "Same date and amount in Tally" };
    }
    items.push(item);
  }
  return { errors, items };
}
