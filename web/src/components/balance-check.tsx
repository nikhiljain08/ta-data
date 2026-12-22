import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Money } from "@/components/ui/money";
import { cn } from "@/lib/utils";

export interface Balance {
  debit: string;
  credit: string;
  difference: string;
  balanced: boolean;
}

export function BalanceCheck({ balance, className }: { balance: Balance; className?: string }) {
  if (balance.balanced) {
    return (
      <p className={cn("inline-flex items-center gap-1.5 rounded-full bg-success px-2.5 py-1 text-xs text-success", className)}>
        <CheckCircle2 aria-hidden className="h-3.5 w-3.5" />
        Debit equals credit (<Money value={balance.debit} />)
      </p>
    );
  }
  return (
    <p role="alert" className={cn("inline-flex items-center gap-1.5 rounded-full bg-danger px-2.5 py-1 text-xs text-danger", className)}>
      <AlertTriangle aria-hidden className="h-3.5 w-3.5" />
      Debit and credit differ by <Money value={balance.difference} />
    </p>
  );
}
