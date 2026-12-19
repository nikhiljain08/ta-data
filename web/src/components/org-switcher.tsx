"use client";

import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type OrgOption = { id: string; name: string };

export function OrgSwitcher({ orgs, currentOrgId }: { orgs: OrgOption[]; currentOrgId: string }) {
  const router = useRouter();
  const current = orgs.find((o) => o.id === currentOrgId);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Switch client"
        className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-sidebar-accent transition-colors w-full min-w-0 cursor-pointer"
      >
        <div className="flex items-center justify-center w-7 h-7 rounded-md bg-primary text-primary-foreground text-xs font-semibold shrink-0">
          {(current?.name ?? "?").slice(0, 2).toUpperCase()}
        </div>
        <span className="flex-1 min-w-0 text-left text-sm font-medium text-sidebar-foreground truncate">
          {current?.name ?? "Client"}
        </span>
        <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56 ml-2" align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs text-muted-foreground">Switch client</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {orgs.map((o) => (
            <DropdownMenuItem
              key={o.id}
              onClick={() => router.push(`/o/${o.id}`)}
              className="flex items-center gap-2 cursor-pointer"
            >
              <span className="flex-1 min-w-0 text-sm truncate">{o.name}</span>
              {o.id === currentOrgId && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
