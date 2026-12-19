const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export function formatInr(n: number, compact = false): string {
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (compact) {
    if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
    if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  }
  return `${sign}₹${inr.format(abs)}`;
}

// Adding INR to USD is meaningless, so a mixed list has no total.
export function sumIfSameCurrency(rows: { currency: string; amount: number }[]): {
  total: number | null;
  currencies: string[];
} {
  const currencies = [...new Set(rows.map((r) => r.currency))].sort();
  if (currencies.length > 1) return { total: null, currencies };
  return { total: rows.reduce((t, r) => t + r.amount, 0), currencies };
}
