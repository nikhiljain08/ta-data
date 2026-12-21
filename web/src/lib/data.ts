import { formatCompact } from "@/lib/format/money";

// Utility functions only — all data comes from Supabase

export const formatCurrency = (value: number, compact = false): string => {
  if (compact) {
    if (!Number.isFinite(value)) return "—";
    // Numbers this large cannot be written as plain digits; the exact helper needs a decimal string.
    if (Math.abs(value) < 1e15) return formatCompact(String(value));
    return `₹${value.toExponential(2)}`;
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
};

export const formatNumber = (value: number): string =>
  new Intl.NumberFormat("en-IN").format(value);

export const formatRelativeTime = (iso: string): string => {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
};
