import Link from "next/link";
import { StateBlock } from "@/components/ui/state-block";

export default function NotFound() {
  return (
    <main className="flex h-full items-center justify-center bg-background p-6">
      <StateBlock
        kind="empty"
        title="This page does not exist"
        hint="The link may be old, or the address was typed wrong."
        className="w-full max-w-md"
        action={<Link href="/" className="mt-3 inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:bg-ink/85">Go to the dashboard</Link>}
      />
    </main>
  );
}
