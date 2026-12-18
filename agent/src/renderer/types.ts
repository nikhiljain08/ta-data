import type { AgentState } from "../main/controller";

export interface CompanyView {
  guid: string;
  name: string;
  status: string;
  lastSync: string;
  records: number;
  /** 0 to 100. Present only while the company is being synced. */
  progress?: number;
}

export interface ViewModel {
  state: AgentState;
  companies: CompanyView[];
  error?: string;
}
