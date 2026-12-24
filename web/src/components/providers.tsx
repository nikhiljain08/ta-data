"use client";

import { MotionConfig } from "framer-motion";
import { ThemeProvider } from "next-themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useEffect, useState } from "react";
import { CompanyProvider } from "@/contexts/company-context";
import { useMonospaceNumbers } from "@/hooks/use-display-prefs";

function NumeralsClassSync() {
  const { enabled } = useMonospaceNumbers();
  useEffect(() => {
    document.documentElement.classList.toggle("numerals-proportional", !enabled);
  }, [enabled]);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30 * 1000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        attribute="class"
        defaultTheme="light"
        enableSystem
        disableTransitionOnChange={false}
      >
        <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <CompanyProvider>
            <NumeralsClassSync />
            {children}
          </CompanyProvider>
        </TooltipProvider>
        </MotionConfig>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
