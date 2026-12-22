import type { AgentState } from "@/components/agent-panel";

export type Progress = { done: number; total: number; entity?: string };

export function progressPercent(p: Progress): number {
  if (p.total <= 0) return 0;
  return Math.min(100, Math.round((p.done / p.total) * 100));
}

const ENTITY: Record<string, string> = {
  companies: "company details", ledger_groups: "ledger groups", stock_groups: "stock groups", voucher_types: "voucher types", stock_items: "stock items", purchase_orders: "purchase orders", deleted_vouchers: "deleted vouchers",
  company: "company details", ledger_group: "ledger groups", unit: "units", stock_group: "stock groups", godown: "godowns",
  voucher_type: "voucher types", stock_item: "stock items", ledger: "ledgers", voucher: "vouchers",
};

export function entityLabel(entity: string): string {
  return ENTITY[entity] ?? entity.replace(/_/g, " ");
}

export function progressLabel(p: Progress): string {
  const base = `${p.done} of ${p.total} · ${progressPercent(p)}%`;
  return p.entity ? `Reading ${entityLabel(p.entity)} · ${base}` : base;
}

export type Headline = { tone: "ok" | "warn" | "info"; title: string; detail: string };

export function agentHeadline(state: AgentState): Headline {
  switch (state) {
    case "idle": return { tone: "ok", title: "Up to date", detail: "TallySync checks Tally for changes on its own. Use Sync now to check straight away." };
    case "syncing": return { tone: "ok", title: "Syncing now", detail: "Reading from Tally. You can keep using the site; numbers may be partial until it finishes." };
    case "paused": return { tone: "info", title: "Paused", detail: "TallySync is not reading from Tally. Your saved data is still here. Resume to start again." };
    case "tally-busy": return { tone: "warn", title: "Tally is busy", detail: "Tally was slow to answer, so TallySync is resting for a moment. It tries again by itself." };
    case "tally-not-found": return { tone: "warn", title: "Tally is not open", detail: "TallySync cannot reach Tally. Your saved data is still shown." };
    case "choose-companies": return { tone: "info", title: "Choose companies", detail: "Pick the companies to read from Tally to begin." };
  }
}

const ADVICE: Record<string, { what: string; advice: string }> = {
  timeout: { what: "Tally took too long to answer", advice: "Tally may be busy with a big task. Wait a few minutes; TallySync tries again by itself." },
  unreachable: { what: "Tally could not be reached", advice: "Open TallyPrime and open your company. Then check that its connection is on (see the steps above)." },
  "app-error": { what: "Tally refused the request", advice: "Make sure the company is open in Tally and no dialog box is waiting for an answer." },
  empty: { what: "Tally sent an empty reply", advice: "Usually a company that is closed or still loading. Open it in Tally and try Sync now." },
  "too-large": { what: "Tally's reply was too large", advice: "TallySync skipped it to stay safe. Nothing in Tally was changed. Tell support if it keeps happening." },
  blocked: { what: "A request was blocked", advice: "TallySync only reads from Tally. It stopped a request that was not a plain read. Nothing was changed." },
  error: { what: "Something went wrong talking to Tally", advice: "Try Sync now. If it keeps happening, restart Tally and TallySync." },
};

export function activityAdvice(outcome: string): { what: string; advice: string } | null {
  if (outcome === "ok") return null;
  return ADVICE[outcome] ?? ADVICE.error ?? null;
}

const FAILURE: Record<string, { text: string; waiting: boolean }> = {
  TallyUnreachable: { text: "Tally was closed or could not be reached", waiting: true },
  TallyTimeout: { text: "Tally took too long to answer", waiting: true },
  TallyQuarantined: { text: "Tally was slow, so TallySync is resting before it tries again", waiting: true },
  TallyEmptyResponse: { text: "Tally sent an empty reply", waiting: true },
  TallyResponseTooLarge: { text: "Tally's reply was too large", waiting: false },
  TallyParseError: { text: "Tally's reply could not be read", waiting: false },
  TooManyMissing: { text: "Many vouchers are missing in Tally, so nothing was removed here. Check that the right company is open in Tally", waiting: false },
  TallyAppError: { text: "Tally refused the request", waiting: false },
};

export function skippedText(n: number): string {
  return `${n} ${n === 1 ? "record" : "records"} from Tally could not be read, so ${n === 1 ? "it is" : "they are"} missing from the figures`;
}

/** Why a sync failed, in plain words. `waiting` = it normally fixes itself on a later try, nothing is broken. */
export function failureText(message: string | null): { text: string; waiting: boolean } {
  return FAILURE[message ?? ""] ?? { text: "The data could not be saved or read", waiting: false };
}
