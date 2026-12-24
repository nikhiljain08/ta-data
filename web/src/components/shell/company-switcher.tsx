"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { rememberedCompany, useCompanyContext } from "@/contexts/company-context";
import { useCompanies, type Company } from "@/hooks/use-tally-data";
import { cn } from "@/lib/utils";

const noSubscribe = () => () => {};

function Badge({ company, className }: { company: Company | null; className?: string }) {
  return (
    <span aria-hidden className={cn("relative flex size-[34px] shrink-0 items-center justify-center rounded-full bg-ink text-xs font-extrabold text-ink-foreground", className)}>
      {company?.initials ?? "CO"}
      <span className={cn("absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-background", company?.hasData ? "bg-[var(--chart-2)]" : "bg-[var(--amber)]")} />
    </span>
  );
}

/** The company whose books every page shows. */
export function CompanySwitcher() {
  const { data: companies = [] } = useCompanies();
  const { companyName, setCompanyName, pickCompany } = useCompanyContext();
  const remembered = useSyncExternalStore(noSubscribe, rememberedCompany, () => null);
  const router = useRouter();
  // The first company, until the user picks one. It is not kept: a remembered company can be missing for a moment.
  const selected = companies.find((c) => c.name === companyName) ?? companies.find((c) => c.name === remembered) ?? companies[0] ?? null;
  const name = selected?.name;
  useEffect(() => {
    if (name) setCompanyName(name);
  }, [name, setCompanyName]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Company: ${name ?? "none"}. Switch company`} className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-full border border-border bg-background py-1 pl-1 pr-3.5 text-left transition-colors hover:bg-card">
        <Badge company={selected} />
        <span className="min-w-0 leading-tight">
          <span className="block max-w-56 truncate text-sm font-bold">{name ?? "Select company"}</span>
          <span className="block truncate text-xs text-muted-foreground max-sm:hidden">Copy of Tally books</span>
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 rounded-2xl p-2">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs text-muted-foreground">Switch company</DropdownMenuLabel>
          {companies.map((c) => (
            <DropdownMenuItem key={c.id} onClick={() => pickCompany(c.name)} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2">
              <Badge company={c} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-semibold">{c.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{c.hasData ? `Last synced ${c.lastSync}` : "Not synced yet"}</span>
              </span>
              {selected?.id === c.id && <Check aria-label="Showing now" className="size-4 shrink-0 text-primary" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer rounded-xl px-2 py-2.5 text-sm font-semibold" onClick={() => router.push("/companies")}>
          <Building2 aria-hidden className="size-4" /> All companies
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
