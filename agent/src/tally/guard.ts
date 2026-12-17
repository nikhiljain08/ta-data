export class WriteBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WriteBlockedError";
  }
}

const TAG = "TALLYREQUEST";
const ALLOWED_VALUE = "Export";
// Only the exact, byte-for-byte form our own request builders emit is accepted.
const EXACT_PAIR = new RegExp(`<${TAG}>${ALLOWED_VALUE}</${TAG}>`, "g");
const ANY_MENTION = new RegExp(TAG, "gi");
// An entity reference inside a tag name could disguise the element name.
const ENTITY_IN_TAG_NAME = /<\/?[A-Za-z0-9_:.-]*&/;

// Comments and CDATA are never produced by us; a mention inside one is hostile.
const HIDDEN = new RegExp(`(<!--|<!\\[CDATA\\[)(?:(?!-->|\\]\\]>)[\\s\\S])*${TAG}`, "i");

/**
 * Fail closed. Every mention of the request-type tag name (any casing, any
 * context) must belong to an exact allowed pair; anything else throws.
 */
export function assertExportOnly(xml: string): void {
  if (typeof xml !== "string") throw new WriteBlockedError("request is not text");
  if (ENTITY_IN_TAG_NAME.test(xml)) throw new WriteBlockedError("entity inside a tag name");
  if (HIDDEN.test(xml)) throw new WriteBlockedError("request type tag inside a comment or CDATA");
  const mentions = (xml.match(ANY_MENTION) ?? []).length;
  const pairs = (xml.match(EXACT_PAIR) ?? []).length;
  if (pairs === 0) throw new WriteBlockedError("no allowed request type found");
  if (mentions !== pairs * 2) throw new WriteBlockedError("request type tag is not exactly the allowed form");
}
