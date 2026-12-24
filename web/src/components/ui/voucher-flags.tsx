import { Pill } from "@/components/ui/pill";

/** Marks a voucher that does not count in the books: cancelled, or optional. */
export function VoucherFlags({ cancelled, optional = false }: { cancelled: boolean; optional?: boolean }) {
  return (
    <>
      {cancelled && <Pill tone="danger">Cancelled</Pill>}
      {optional && <Pill tone="quiet">Optional</Pill>}
    </>
  );
}
