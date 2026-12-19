export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { agentCall } from "@/lib/local/client";
import { num } from "@/lib/local/adapt";
import { guard, json, scopeOf } from "@/lib/local/serve";

type G = { group: string; positive: string; opposite: string; net: string };

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json(null);
  const groups = await agentCall<G[]>("group-sums", { company: scope });
  const add = new Map<string, { pos: number; net: number }>();
  for (const g of groups) {
    const a = add.get(g.group) ?? { pos: 0, net: 0 };
    a.pos += num(g.positive);
    a.net += num(g.net);
    add.set(g.group, a);
  }
  // Only the ledger's own parent group is known locally, so a nested custom group is not rolled up into its parent.
  const pos = (...names: string[]) => names.reduce((t, n) => t + (add.get(n)?.pos ?? 0), 0);
  const sales = pos("Sales Accounts"), directIncome = pos("Direct Incomes", "Direct Income"), indirectInc = pos("Indirect Incomes", "Indirect Income");
  const purchases = pos("Purchase Accounts"), directExp = pos("Direct Expenses"), indirectExp = pos("Indirect Expenses");
  const totalIncome = sales + directIncome + indirectInc;
  const cogs = purchases + directExp;
  const grossProfit = sales + directIncome - cogs;
  const netProfit = grossProfit + indirectInc - indirectExp;
  const bankBalance = Math.max((add.get("Bank Accounts")?.net ?? 0) + (add.get("Cash-in-Hand")?.net ?? 0), 0);
  const receivables = pos("Sundry Debtors"), payables = pos("Sundry Creditors");
  const currentAssets = bankBalance + receivables + pos("Current Assets", "Stock-in-Hand", "Deposits (Asset)", "Loans & Advances (Asset)");
  const fixedAssets = pos("Fixed Assets"), investments = pos("Investments");
  const totalAssets = currentAssets + fixedAssets + investments;
  const currentLiab = payables + pos("Duties & Taxes", "Provisions", "Current Liabilities");
  const longTermLoans = pos("Loans (Liability)", "Secured Loans", "Unsecured Loans", "Bank OD A/c", "Bank OD Account");
  const capital = pos("Capital Account", "Reserves & Surplus");
  const totalExp = purchases + directExp + indirectExp;
  const r1 = (n: number) => Math.round(n * 10) / 10, r2 = (n: number) => Math.round(n * 100) / 100;
  return json({
    hasData: totalIncome > 0 || totalExp > 0, hasBalanceSheet: totalAssets > 0 || capital > 0,
    sales, directIncome, indirectInc, totalIncome, purchases, directExp, indirectExp, cogs, grossProfit, netProfit,
    grossMargin: r1(totalIncome > 0 ? (grossProfit / totalIncome) * 100 : 0), netMargin: r1(totalIncome > 0 ? (netProfit / totalIncome) * 100 : 0),
    currentAssets, fixedAssets, investments, totalAssets, currentLiab, longTermLoans, totalLiab: currentLiab + longTermLoans, capital,
    receivables, payables, bankBalance,
    currentRatio: r2(currentLiab > 0 ? currentAssets / currentLiab : 0), debtEquity: r2(capital > 0 ? longTermLoans / capital : 0), roe: r1(capital > 0 ? (netProfit / capital) * 100 : 0),
    receivDays: 0, payableDays: 0,
    expBreakdown: [{ name: "Purchases / COGS", amount: purchases }, { name: "Direct Expenses", amount: directExp }, { name: "Indirect Expenses", amount: indirectExp }]
      .filter((e) => e.amount > 0).map((e) => ({ ...e, pct: totalExp > 0 ? Math.round((e.amount / totalExp) * 100) : 0 })),
  });
});
