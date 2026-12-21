import { num, str, type AgentRow } from "./adapt";

export interface PartyRow {
  id: number | null;
  name: string;
  company: string;
  currency: string;
  state: string;
  gstin: string;
  /** Tally-signed closing balance text (debit negative); null when the party has no ledger row. */
  balance: string | null;
  billed: string;
  voucherCount: number;
  lastDate: string;
}

export function adaptParty(r: AgentRow): PartyRow {
  const id = r.ledger_id === null || r.ledger_id === undefined ? null : num(r.ledger_id);
  return {
    id,
    name: str(r.name),
    company: str(r.company_name),
    currency: str(r.currency),
    state: str(r.state),
    gstin: str(r.gstin),
    balance: r.closing_balance === null || r.closing_balance === undefined ? (r.balance === null || r.balance === undefined ? null : str(r.balance)) : str(r.closing_balance),
    billed: str(r.billed),
    voucherCount: num(r.voucher_count),
    lastDate: str(r.last_date),
  };
}
