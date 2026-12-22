import { ENTITY_SPECS, fetchList, type EntityName } from "./entities";
import { COLLECTION_TYPES, COMPANY_NAME_PATTERN, EXPORT_REQUEST_VALUE } from "./guard";
import { parseDate } from "./values";

export class RequestBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RequestBuildError";
  }
}

export function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&apos;"));
}

function checkDate(label: string, v: string | undefined): string | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== "string" || !/^\d{8}$/.test(v)) throw new RequestBuildError(`${label} must be YYYYMMDD`);
  try {
    parseDate(v);
  } catch {
    throw new RequestBuildError(`${label} is not a real date: ${v}`);
  }
  return v;
}

/**
 * One Export / Collection request that defines its own collection inline (no TDL
 * file). Fields are plain FETCH / NATIVEMETHOD names: no $$ functions, so the
 * guard's expression allow-list accepts it. Booleans therefore come back in
 * Tally's native Yes/No form. The output is the exact compact shape the guard
 * demands, and send() still runs the guard on it.
 */
export function buildCollectionRequest(
  entity: EntityName,
  o: {
    company?: string;
    fromDate?: string;
    toDate?: string;
    /** Only the AlterID of each record (a light request that lets the agent plan small slices). */
    idsOnly?: boolean;
    /** Only the GUID, AlterID and date of each voucher, to compare what Tally has with what is stored. */
    listOnly?: boolean;
    /** Only records whose AlterID is in this closed range (a slice). */
    alter?: { from: number; to: number };
  },
): string {
  const spec = Object.hasOwn(ENTITY_SPECS, entity) ? ENTITY_SPECS[entity] : undefined;
  if (spec === undefined) throw new RequestBuildError(`unknown entity: ${String(entity)}`);
  // The company list is asked before any company is known, so only that entity may omit the name.
  const needsCompany = entity !== "companies";
  if (needsCompany || o.company !== undefined) {
    if (typeof o.company !== "string" || !COMPANY_NAME_PATTERN.test(o.company)) {
      throw new RequestBuildError("company name is empty or has characters the request guard does not allow");
    }
  }
  const from = checkDate("fromDate", o.fromDate);
  const to = checkDate("toDate", o.toDate);
  if (from !== undefined && to !== undefined && from > to) throw new RequestBuildError("fromDate is after toDate");

  if (o.alter !== undefined) {
    const { from: a, to: b } = o.alter;
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 0 || b < a) throw new RequestBuildError("alter range is not valid");
  }
  const { scalars, all } = o.idsOnly === true ? { scalars: ["AlterID"], all: ["AlterID"] } : o.listOnly === true ? { scalars: ["GUID", "AlterID", "Date"], all: ["GUID", "AlterID", "Date"] } : fetchList(spec);
  const sv =
    "<SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>" +
    (o.company === undefined ? "" : `<SVCURRENTCOMPANY>${escapeXml(o.company)}</SVCURRENTCOMPANY>`) +
    (from === undefined ? "" : `<SVFROMDATE>${from}</SVFROMDATE>`) +
    (to === undefined ? "" : `<SVTODATE>${to}</SVTODATE>`);
  const collection =
    `<COLLECTION NAME="${spec.tsName}" ISMODIFY="No" ISINITIALIZE="Yes" ISOPTION="No" ISINTERNAL="No">` +
    `<TYPE>${spec.type}</TYPE><FETCH>${all.join(", ")}</FETCH><NATIVEMETHOD>${scalars.join(", ")}</NATIVEMETHOD>` +
    (spec.filter ? `<FILTER>${spec.filter.name}</FILTER>` : "") +
    (o.alter ? "<FILTER>TSAlter</FILTER>" : "") +
    "</COLLECTION>" +
    (spec.filter ? `<SYSTEM TYPE="Formulae" NAME="${spec.filter.name}">${spec.filter.formula}</SYSTEM>` : "") +
    (o.alter ? `<SYSTEM TYPE="Formulae" NAME="TSAlter">$AlterID >= ${o.alter.from} And $AlterID &lt;= ${o.alter.to}</SYSTEM>` : "");
  return (
    `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>${EXPORT_REQUEST_VALUE}</TALLYREQUEST><TYPE>Collection</TYPE><ID>${spec.tsName}</ID></HEADER>` +
    `<BODY><DESC><STATICVARIABLES>${sv}</STATICVARIABLES><TDL><TDLMESSAGE>${collection}</TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`
  );
}

/**
 * Export of ONE master object by name, as Tally defines it (no TDL, no FETCH list). Used by Plan 0 to see every
 * stored field Tally has for a record. Read-only like every request; send() still runs the guard on it.
 */
export function buildObjectRequest(type: string, name: string, company: string): string {
  if (!COLLECTION_TYPES.includes(type)) throw new RequestBuildError(`unknown object type: ${String(type)}`);
  if (typeof name !== "string" || !COMPANY_NAME_PATTERN.test(name)) throw new RequestBuildError("object name is empty or has characters the request guard does not allow");
  if (typeof company !== "string" || !COMPANY_NAME_PATTERN.test(company)) throw new RequestBuildError("company name is empty or has characters the request guard does not allow");
  return (
    `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>${EXPORT_REQUEST_VALUE}</TALLYREQUEST><TYPE>Object</TYPE><SUBTYPE>${type}</SUBTYPE><ID TYPE="Name">${escapeXml(name)}</ID></HEADER>` +
    `<BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT><SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY></STATICVARIABLES></DESC></BODY></ENVELOPE>`
  );
}

/**
 * Export of one of Tally's own reports (TYPE Data, e.g. "Trial Balance"). Read-only like every request; no TDL.
 * Used by Plan 0 to get Tally's own balances without asking a Ledger collection for them (that crashes Tally).
 */
export function buildReportRequest(report: string, company: string, fromDate: string, toDate: string, explode = false, group?: string): string {
  if (typeof report !== "string" || !/^[A-Za-z0-9 _.-]{1,100}$/.test(report)) throw new RequestBuildError("report name is not allowed");
  if (typeof company !== "string" || !COMPANY_NAME_PATTERN.test(company)) throw new RequestBuildError("company name is empty or has characters the request guard does not allow");
  const from = checkDate("fromDate", fromDate);
  const to = checkDate("toDate", toDate);
  if (from === undefined || to === undefined || from > to) throw new RequestBuildError("report needs a valid date range");
  if (group !== undefined && (typeof group !== "string" || !COMPANY_NAME_PATTERN.test(group))) throw new RequestBuildError("group name is empty or has characters the request guard does not allow");
  return (
    `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>${EXPORT_REQUEST_VALUE}</TALLYREQUEST><TYPE>Data</TYPE><ID>${report}</ID></HEADER>` +
    `<BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT><SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY><SVFROMDATE>${from}</SVFROMDATE><SVTODATE>${to}</SVTODATE>${explode ? "<EXPLODEFLAG>Yes</EXPLODEFLAG>" : ""}${group === undefined ? "" : `<GROUPNAME>${escapeXml(group)}</GROUPNAME>`}</STATICVARIABLES></DESC></BODY></ENVELOPE>`
  );
}
