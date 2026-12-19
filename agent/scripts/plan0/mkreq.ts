// Plan 0: write one collection request to a file (sends nothing). Usage: mkreq <out> <entity> <company> <from> <to> [ids]
import { writeFileSync } from "node:fs";
import type { EntityName } from "../../src/tally/entities";
import { buildCollectionRequest } from "../../src/tally/requests";
const [out, entity, company, from, to, ids] = process.argv.slice(2);
writeFileSync(out!, buildCollectionRequest(entity as EntityName, { company, fromDate: from, toDate: to, idsOnly: ids === "ids" }));
