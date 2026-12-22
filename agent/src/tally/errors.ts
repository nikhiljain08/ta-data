/** Error classes shared by the client and the parsers. No I/O here. */
export class TallyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
export class TallyUnreachable extends TallyError {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}
export class TallyTimeout extends TallyError {}
/** A request that timed out is not sent again for a while: on a real Tally a request that hangs may be a crash dialog. */
export class TallyQuarantined extends TallyError {}
/** So many of our vouchers are not in Tally's list that the list is more likely wrong than the vouchers deleted. Nothing is removed. */
export class TooManyMissing extends TallyError {}
export class TallyEmptyResponse extends TallyError {}
export class TallyResponseTooLarge extends TallyError {}
export class TallyParseError extends TallyError {}
export class TallyAppError extends TallyError {
  constructor(
    message: string,
    readonly lineError: string,
    readonly kind: "not_open" | "other" = "other",
  ) {
    super(message);
  }
}

// Substring list for "company not open"-style messages. v1 saw "Company not available" and
// "No active company open in Tally"; the rest are expected wordings. Verify in the Plan 0 trial.
const NOT_OPEN = [
  "no active company",
  "company not available",
  "company is not available",
  "not open",
  "not opened",
  "not loaded",
  "could not set 'svcurrentcompany'",
  "unable to find company",
  "company not found",
];

export function appErrorKind(message: string): "not_open" | "other" {
  const m = message.toLowerCase();
  return NOT_OPEN.some((s) => m.includes(s)) ? "not_open" : "other";
}

