export const dynamic = "force-dynamic";
import { colorOf, initials } from "@/lib/local/adapt";
import { getCompanies, guard, json } from "@/lib/local/serve";

export const GET = guard(async () => {
  const cs = await getCompanies();
  return json(cs.map((c) => ({
    id: String(c.id), name: c.name, initials: initials(c.name), color: colorOf(c.name),
    lastSyncAt: c.lastSyncAt, hasData: c.hasData,
    lastSync: c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "never",
    booksFrom: c.booksFrom,
  })));
});
