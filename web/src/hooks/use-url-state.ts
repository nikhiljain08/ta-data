"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { mergeParams } from "@/lib/url-state";

export function useUrlState(key: string): [string, (v: string | null) => void] {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const value = params.get(key) ?? "";
  const set = useCallback(
    (v: string | null) => {
      const qs = mergeParams(window.location.search.slice(1), { [key]: v });
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [key, pathname, router],
  );
  return [value, set];
}
