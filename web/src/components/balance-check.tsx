import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Money } from "@/components/ui/money";
import { cn } from "@/lib/utils";

export interface Balance {
  debit: string;
  credit: string;
  difference: string;
  balanced: boolean;
}

const BOX = "inline-flex w-fit items-center gap-2 rounded-full px-4 py-2 text-sm font-bold [&_svg]:size-4 [&_svg]:shrink-0";

export function BalanceCheck({ balance, className }: { balance: Balance; className?: string }) {
  if (balance.balanced) {
    return (
      <p className={cn(BOX, "bg-success text-success", className)}>
        <CheckCircle2 aria-hidden />
        <span>Debit equals credit (<Money value={balance.debit} />)</span>
      </p>
    );
  }
  return (
    <p role="alert" className={cn(BOX, "bg-danger text-danger", className)}>
      <AlertTriangle aria-hidden />
      <span>Debit and credit differ by <Money value={balance.difference} /></span>
    </p>
  );
}
