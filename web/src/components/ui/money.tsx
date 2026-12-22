import { cn } from "@/lib/utils";
import { formatCompact, formatDrCr, formatMoney } from "@/lib/format/money";

interface MoneyProps {
  value: string | null | undefined;
  mode?: "full" | "compact" | "drcr";
  /** For "compact" only. */
  currency?: string;
  hasData?: boolean;
  className?: string;
}

export function Money({ value, mode = "full", currency, hasData = true, className }: MoneyProps) {
  if (!hasData) {
    return <span className={cn("text-muted-foreground", className)}>Not available yet</span>;
  }
  const text =
    mode === "compact" ? formatCompact(value, currency) : mode === "drcr" ? formatDrCr(value) : formatMoney(value);
  return <span className={cn("num", className)}>{text}</span>;
}
