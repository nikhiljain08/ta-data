import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { cn } from "@/lib/utils";

// Going to print restarts the entrance animation, which would put half-faded panels on paper.
const FRAME = "min-h-full px-4 pb-8 pt-4 md:pl-3 md:pr-7 print:[&_*]:animate-none!";

export interface BackTo {
  href: string;
  label: string;
}

/** The frame of one ledger, voucher, item or order: title, way back, then rows of panels. */
export function DetailPage({ kicker, title, subtitle, back, actions, children }: { kicker: string; title: string; subtitle?: string; back: BackTo; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className={FRAME}>
      <PageHeader
        kicker={kicker}
        title={title}
        subtitle={subtitle}
        actions={
          <>
            <Link href={back.href} className={cn(buttonVariants({ variant: "outline" }), "print:hidden")}>
              <ArrowLeft aria-hidden /> {back.label}
            </Link>
            {actions}
          </>
        }
      />
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  );
}

/** Panels side by side while they fit; each grows to fill its line and takes a line of its own on a phone. */
export function PanelRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-wrap gap-4", className)}>{children}</div>;
}

/** Shown in place of a detail page: could not be read, or not there. */
export function DetailMessage({ kind, title, hint, action }: { kind: "error" | "empty"; title?: string; hint?: string; action?: ReactNode }) {
  return (
    <div className={FRAME}>
      <StateBlock kind={kind} title={title} hint={hint} action={action && <div className="mt-3">{action}</div>} />
    </div>
  );
}

export function BackButton({ href, label }: BackTo) {
  return <Link href={href} className={buttonVariants()}>{label}</Link>;
}
