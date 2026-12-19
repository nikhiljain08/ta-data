"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

interface CompanyContextValue {
  companyName: string | null;
  setCompanyName: (name: string) => void;
}

const CompanyContext = createContext<CompanyContextValue>({
  companyName: null,
  setCompanyName: () => {},
});

export function CompanyProvider({ children }: { children: ReactNode }) {
  const [companyName, setCompanyName] = useState<string | null>(null);
  return (
    <CompanyContext.Provider value={{ companyName, setCompanyName }}>
      {children}
    </CompanyContext.Provider>
  );
}

export function useCompanyContext() {
  return useContext(CompanyContext);
}
