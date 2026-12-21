const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const STALE_AFTER_MS = 6 * 3_600_000;

export function parseTallyDate(
  value: string | null | undefined,
): { y: number; m: number; d: number } | null {
  if (!value || !/^\d{8}$/.test(value)) return null;
  const y = Number(value.slice(0, 4));
  const m = Number(value.slice(4, 6));
  const d = Number(value.slice(6, 8));
  if (y < 1 || m < 1 || m > 12 || d < 1) return null;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return d > days ? null : { y, m, d };
}

export function formatTallyDate(value: string | null | undefined): string {
  const p = parseTallyDate(value);
  if (!p) return "—";
  return `${String(p.d).padStart(2, "0")} ${MONTHS[p.m - 1]} ${p.y}`;
}

function ageMs(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : now.getTime() - t;
}

export function formatAgo(iso: string | null | undefined, now: Date = new Date()): string {
  const ms = ageMs(iso, now);
  if (ms === null) return "never";
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}

export function freshnessLevel(
  iso: string | null | undefined,
  now: Date = new Date(),
): "fresh" | "stale" | "never" {
  const ms = ageMs(iso, now);
  if (ms === null) return "never";
  return ms < STALE_AFTER_MS ? "fresh" : "stale";
}
