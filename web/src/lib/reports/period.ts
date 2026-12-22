import { formatTallyDate, parseTallyDate } from "@/lib/format/date";

export type PeriodKey = "fy" | "last-fy" | "month" | "all" | "custom";
export const PERIOD_KEYS: readonly PeriodKey[] = ["fy", "last-fy", "month", "all", "custom"];

export interface Period {
  key: PeriodKey;
  from: string | null;
  to: string | null;
  label: string;
  error?: string;
}

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");
const ymd = (y: number, m: number, d: number): string => `${pad(y, 4)}${pad(m)}${pad(d)}`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function fyOf(startYear: number): Period {
  return { key: "fy", from: ymd(startYear, 4, 1), to: ymd(startYear + 1, 3, 31), label: `FY ${startYear}-${pad((startYear + 1) % 100)}` };
}

export function resolvePeriod(input: { period?: string | null; from?: string | null; to?: string | null }, now: Date = new Date()): Period {
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  switch (input.period) {
    case "last-fy":
      return { ...fyOf(fyStart - 1), key: "last-fy" };
    case "month": {
      const y = now.getFullYear();
      const m = now.getMonth() + 1;
      return { key: "month", from: ymd(y, m, 1), to: ymd(y, m, new Date(y, m, 0).getDate()), label: `${MONTHS[m - 1]} ${y}` };
    }
    case "all":
      return { key: "all", from: null, to: null, label: "All dates" };
    case "custom": {
      const from = input.from || null;
      const to = input.to || null;
      const bad = [from, to].some((d) => d !== null && parseTallyDate(d) === null);
      const label = from && to ? `${formatTallyDate(from)} to ${formatTallyDate(to)}` : from ? `From ${formatTallyDate(from)}` : to ? `Up to ${formatTallyDate(to)}` : "All dates";
      if (bad) return { key: "custom", from: null, to: null, label, error: "Enter valid dates." };
      if (from !== null && to !== null && from > to) return { key: "custom", from: null, to: null, label, error: "The end date is before the start date." };
      return { key: "custom", from, to, label };
    }
    default:
      return fyOf(fyStart);
  }
}

export function tallyToIso(v: string | null | undefined): string {
  const p = parseTallyDate(v);
  return p ? `${pad(p.y, 4)}-${pad(p.m)}-${pad(p.d)}` : "";
}

export function isoToTally(v: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const t = `${m[1]}${m[2]}${m[3]}`;
  return parseTallyDate(t) ? t : null;
}
