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
  /** Records in the first slice of an entity or window. 0 = ask for everything in one request (tests only). Slices then grow while Tally answers fast. */
  sliceStart: number;
  /** A request that took this long means Tally is struggling: the answer is kept, then that work is paused. */
  coolOffMs: number;
  /** How long that work stays paused. */
  coolOffWaitMs: number;
  steadyPollMs: number;
  /** Max records per batch in steady state. */
  steadyUploadBatch: number;
  /** One month per request. */
  maxWindowDays: number;
  processPriority: "belowNormal";
}

export const DEFAULTS: AgentConfig = {
  tallyTimeoutMs: 60_000,
  coolOffMs: 15_000,
  coolOffWaitMs: 600_000,
  dutyFactorSteady: 2,
  dutyFactorInitial: 4,
  minGapMs: 500,
  maxRecords: 500,
  slowMs: 12_000,
  fastMs: 7_000,
  backoffMs: [30_000, 60_000, 120_000, 300_000],
  busyAfterFailures: 3,
  uploadBatch: 200,
  sliceStart: 25,
  steadyPollMs: 300_000,
  steadyUploadBatch: 50,
  maxWindowDays: 31,
  processPriority: "belowNormal",
};
