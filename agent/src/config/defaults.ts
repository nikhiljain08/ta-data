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
  /** Alias of maxUploadsInFlightSteady (single source of truth). */
  maxUploadsInFlight: number;
  maxUploadsInFlightInitial: number;
  maxUploadsInFlightSteady: number;
  /** Max records per upload in steady state. */
  steadyUploadBatch: number;
  /** One month per request. */
  maxWindowDays: number;
  processPriority: "belowNormal";
}

const UPLOADS_IN_FLIGHT_STEADY = 4;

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
  maxUploadsInFlight: UPLOADS_IN_FLIGHT_STEADY,
  maxUploadsInFlightInitial: 1,
  maxUploadsInFlightSteady: UPLOADS_IN_FLIGHT_STEADY,
  steadyUploadBatch: 50,
  maxWindowDays: 31,
  processPriority: "belowNormal",
};
