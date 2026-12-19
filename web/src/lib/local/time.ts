export function lastSyncLabel(iso: string | null, now: Date): string {
  if (!iso) return "Never";
  const min = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}

// Tally dates are YYYYMMDD text; show them as DD-MM-YYYY.
export function formatTallyDate(d: string | null | undefined): string {
  return d && /^\d{8}$/.test(d) ? `${d.slice(6)}-${d.slice(4, 6)}-${d.slice(0, 4)}` : d || "-";
}
