"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bell, CircleCheck } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAttention } from "@/hooks/use-attention";
import { cn } from "@/lib/utils";

const today = () => new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const never = () => () => {};

/** Today's date and how many things need a look. */
export function AttentionMenu() {
  const items = useAttention();
  const router = useRouter();
  // The server's day can differ from the reader's.
  const date = useSyncExternalStore(never, today, () => "");
  const n = items?.length ?? 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={items === undefined ? "Needs attention: checking" : `Needs attention: ${n}`} className="flex h-11 shrink-0 cursor-pointer items-center gap-2.5 rounded-full border border-border bg-background px-3 text-sm font-bold transition-colors hover:bg-card">
        <Bell aria-hidden className="size-[18px]" />
        <span className="whitespace-nowrap max-lg:hidden">{date}</span>
        <span className={cn("num flex size-6 items-center justify-center rounded-full text-xs", n > 0 ? "bg-ink text-ink-foreground" : "bg-muted text-foreground")}>{items === undefined ? "" : n}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 rounded-2xl p-2">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs text-muted-foreground">Needs attention</DropdownMenuLabel>
          {n === 0 ? (
            <p className="flex items-center gap-2.5 px-2 py-3 text-sm"><CircleCheck aria-hidden className="size-4 shrink-0 text-success" />{items === undefined ? "Checking" : "Nothing needs a look"}</p>
          ) : items!.map((a) => (
            <DropdownMenuItem key={a.id} onClick={() => router.push(a.href ?? "/sync")} className="flex cursor-pointer items-start gap-2.5 rounded-xl px-2 py-2.5 text-sm">
              <AlertTriangle aria-hidden className={cn("mt-0.5 size-4 shrink-0", a.level === "danger" ? "text-danger" : "text-warning")} />
              {a.text}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
