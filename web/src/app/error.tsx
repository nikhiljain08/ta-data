"use client";

import { StateBlock } from "@/components/ui/state-block";

// Without this, a page that throws shows Next's own bare error screen instead of the site's look.
export default function PageError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex h-full items-center justify-center bg-background p-6">
      <StateBlock
        kind="error"
        hint="This page could not be shown. Try again. If it keeps happening, restart TallySync."
        className="w-full max-w-md"
        action={<button type="button" onClick={reset} className="mt-3 inline-flex h-10 cursor-pointer items-center rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:bg-ink/85">Try again</button>}
      />
    </main>
  );
}
