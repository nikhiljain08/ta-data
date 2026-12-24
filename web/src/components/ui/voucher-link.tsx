import Link from "next/link";
import { VoucherFlags } from "@/components/ui/voucher-flags";
import { VoucherTypePill } from "@/components/ui/voucher-type-pill";

interface VoucherLinkProps {
  id: number;
  number: string;
  type: string;
  cancelled: boolean;
  optional?: boolean;
  /** A second, quieter line. */
  under?: string;
}

/** A voucher inside another page's table: its number, its type, and whether it counts. */
export function VoucherLink({ id, number, type, cancelled, optional, under }: VoucherLinkProps) {
  return (
    <>
      <span className="flex items-center gap-2">
        <Link href={`/voucher/${id}`} className="whitespace-nowrap rounded font-bold text-primary hover:underline">{number || `#${id}`}</Link>
        <VoucherTypePill type={type} />
        <VoucherFlags cancelled={cancelled} optional={optional} />
      </span>
      {under && <span className="mt-0.5 block text-xs text-muted-foreground">{under}</span>}
    </>
  );
}
