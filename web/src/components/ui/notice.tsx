import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const TONES = { warning: "bg-warning text-warning", danger: "bg-danger text-danger", success: "bg-success text-success", plain: "bg-surface text-foreground" } as const;

/** A coloured message box with an icon. */
export function Notice({ tone = "warning", icon, title, children, role, className }: { tone?: keyof typeof TONES; icon?: ReactNode; title?: ReactNode; children?: ReactNode; role?: "note" | "alert" | "status"; className?: string }) {
  return (
    <div role={role} className={cn("flex items-start gap-3 rounded-2xl px-4 py-3 text-sm", TONES[tone], className)}>
      {icon && <span aria-hidden className="mt-0.5 shrink-0 [&_svg]:size-4">{icon}</span>}
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold">{title}</p>}
        {children}
      </div>
    </div>
  );
}
