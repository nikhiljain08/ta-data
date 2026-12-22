export const dynamic = "force-dynamic";
import { colorOf, initials } from "@/lib/local/adapt";
import { getCompanies, guard, json } from "@/lib/local/serve";

export const GET = guard(async () => {
  const cs = await getCompanies();
  return json(cs.map((c) => ({
    id: String(c.id), name: c.name, initials: initials(c.name), type: "Company", city: "", color: colorOf(c.name),
    syncStatus: "live" as const, lastSyncAt: c.lastSyncAt, hasData: c.hasData,
    lastSync: c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "never",
    revenue: 0, profit: 0, receivables: 0, gstin: "", country: "", state: "", booksFrom: c.booksFrom, startingFrom: c.booksFrom, endingAt: "", alterId: 0,
  })));
});
