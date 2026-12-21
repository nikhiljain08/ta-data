import { formatTallyDate, parseTallyDate } from "@/lib/format/date";

export function DateText({ value, className }: { value: string | null | undefined; className?: string }) {
  const p = parseTallyDate(value);
  if (!p) return <span className={className}>—</span>;
  const iso = `${String(p.y).padStart(4, "0")}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
  return (
    <time dateTime={iso} className={className}>
      {formatTallyDate(value)}
    </time>
  );
}
