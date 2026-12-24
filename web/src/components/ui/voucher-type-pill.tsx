import { Pill, type PillTone } from "@/components/ui/pill";

// Orders and notes come first: "Sales Order" and "Receipt Note" move no money, so they never take a money tone.
const RULES: readonly [RegExp, PillTone][] = [
  [/order|note/i, "quiet"],
  [/sales?\b/i, "iris"],
  [/purchase/i, "amber"],
  [/receipt/i, "success"],
];

export function voucherTypeTone(type: string): PillTone {
  return RULES.find(([re]) => re.test(type))?.[1] ?? "quiet";
}

/** A voucher type as a small label, one tone per kind of voucher; the word always says it too. */
export function VoucherTypePill({ type }: { type: string }) {
  return <Pill tone={voucherTypeTone(type)}>{type}</Pill>;
}
