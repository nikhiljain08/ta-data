"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

/** `label` shows the words next to the icon. */
export function ThemeToggle({ className, label = false }: { className?: string; label?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const name = "Switch between light and dark";
  return (
    <button type="button" aria-label={name} title={name} onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} className={className}>
      <Moon aria-hidden className="dark:hidden" />
      <Sun aria-hidden className="hidden dark:block" />
      {label && <span>Light or dark</span>}
    </button>
  );
}
