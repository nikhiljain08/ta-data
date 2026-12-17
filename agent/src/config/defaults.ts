export interface AgentConfig {
  tallyTimeoutMs: number;
  dutyFactorSteady: number;
  dutyFactorInitial: number;
  minGapMs: number;
  maxRecords: number;
  slowMs: number;
  fastMs: number;
  backoffMs: number[];
  busyAfterFailures: number;
  uploadBatch: number;
  uploadMaxBatch: number;
  uploadGapMs: number;
  queueMax: number;
  steadyPollMs: number;
  /** Steady-state parallel uploads (the plan names this field). */
  maxUploadsInFlight: number;
  maxUploadsInFlightInitial: number;
  maxUploadsInFlightSteady: number;
  /** Max records per upload in steady state. */
  steadyUploadBatch: number;
}

export const DEFAULTS: AgentConfig = {
  tallyTimeoutMs: 60_000,
  dutyFactorSteady: 2,
  dutyFactorInitial: 4,
  minGapMs: 500,
  maxRecords: 500,
  slowMs: 10_000,
  fastMs: 2_000,
  backoffMs: [30_000, 60_000, 120_000, 300_000],
  busyAfterFailures: 3,
  uploadBatch: 200,
  uploadMaxBatch: 1000,
  uploadGapMs: 250,
  queueMax: 3,
  steadyPollMs: 300_000,
  maxUploadsInFlight: 4,
  maxUploadsInFlightInitial: 1,
  maxUploadsInFlightSteady: 4,
  steadyUploadBatch: 50,
};
