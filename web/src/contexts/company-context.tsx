"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

const PICKED_KEY = "tally:company";

/** The company picked last time in this browser; storage can be blocked, then nothing is remembered. */
export function rememberedCompany(): string | null {
  try { return localStorage.getItem(PICKED_KEY); } catch { return null; }
}

interface CompanyContextValue {
  companyName: string | null;
  setCompanyName: (name: string) => void;
  /** The user's own choice: also kept for the next visit. */
  pickCompany: (name: string) => void;
}

const CompanyContext = createContext<CompanyContextValue>({
  companyName: null,
  setCompanyName: () => {},
  pickCompany: () => {},
});

export function CompanyProvider({ children }: { children: ReactNode }) {
  const [companyName, setCompanyName] = useState<string | null>(null);
  const pickCompany = useCallback((name: string) => {
    setCompanyName(name);
    try { localStorage.setItem(PICKED_KEY, name); } catch { /* the choice still holds until a reload */ }
  }, []);
  return (
    <CompanyContext.Provider value={{ companyName, setCompanyName, pickCompany }}>
      {children}
    </CompanyContext.Provider>
  );
}

export function useCompanyContext() {
  return useContext(CompanyContext);
}
