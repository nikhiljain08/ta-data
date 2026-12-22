export type VType = "Sales" | "Purchase" | "Payment" | "Receipt";
export type GstType = "Regular" | "Composition" | "Unregistered";
/** openingPaise: debit is negative, as Tally expects. */
export interface Ledger { row: number; name: string; group: string; openingPaise: number; gstin?: string; gstType?: GstType; address?: string; state?: string }
export interface Line { row: number; ledger: string; paise: number; debit: boolean }
/** date is YYYYMMDD. */
export interface Voucher { row: number; ref: string; date: string; type: VType; number?: string; narration?: string; lines: Line[] }
export interface RowError { sheet: "Ledgers" | "Vouchers"; row: number; column: string; cell: string; message: string }
export interface TallyVoucher { date: string; type: string; number: string; reference: string; party: string; paise: number }
/** ledgerNames includes aliases. */
export interface TallyState { company: string; groups: string[]; ledgerNames: string[]; /** Any name or alias, normalised, to the ledger's main name. */ mainNames?: Record<string, string>; voucherTypes: { name: string; automatic: boolean }[]; vouchers: TallyVoucher[] }
export interface Item { key: string; kind: "ledger" | "voucher"; record: Ledger | Voucher; status: "new" | "warn" | "skip"; reason?: string }
export interface Plan { errors: RowError[]; items: Item[] }
export type Outcome = "created" | "skipped" | "failed" | "unknown" | "not-sent";
export interface Result { item: Item; outcome: Outcome; reason?: string }
export interface Tally {
  /** Throws TallyOff if not connected, TallyNoReply on timeout or a broken connection. */
  post(xml: string): Promise<string>;
}
