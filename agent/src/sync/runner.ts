import type { AgentConfig } from "../config/defaults";
import type { Governor, Mode } from "../sched/governor";
import type { TallyClient } from "../tally/client";
import type { EntityName } from "../tally/entities";
import { TallyTimeout } from "../tally/errors";
import { parseEntity, type EntityRecord } from "../tally/parse";
import { buildCollectionRequest } from "../tally/requests";
import type { Window } from "./planner";
import type { SyncStore } from "./store";

export type Batch = { company_guid: string; entity: EntityName; records: EntityRecord[]; max_alter_id: number };

export interface RunnerDeps {
  tally: Pick<TallyClient, "send">;
  governor: Governor;
  store: SyncStore;
  sink: (batch: Batch) => Promise<void>;
  cfg: AgentConfig;
  guidOf: (company: string) => string;
}

const MAX_ATTEMPTS = 3;

const toDate = (s: string): Date => new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
const fmt = (d: Date): string => d.toISOString().slice(0, 10).replaceAll("-", "");

export class Runner {
  constructor(private readonly d: RunnerDeps) {}

  async runWindow(w: Window, mode: Mode): Promise<void> {
    if (this.d.store.isDone(w)) return;
    const size = mode === "initial" ? this.d.cfg.uploadBatch : this.d.cfg.steadyUploadBatch;
    const guid = this.d.guidOf(w.company);
    let maxAlter = 0;
    let held: EntityRecord[] | null = null;
    let buf: EntityRecord[] = [];
    // Hold one batch back: only the last one of the window carries max_alter_id.
    const flush = async (last: boolean): Promise<void> => {
      if (held !== null) await this.d.sink({ company_guid: guid, entity: w.entity, records: held, max_alter_id: last && buf.length === 0 ? maxAlter : 0 });
      held = null;
    };
    for await (const rec of this.records(w, mode)) {
      if (typeof rec["alter_id"] === "number") maxAlter = Math.max(maxAlter, rec["alter_id"]);
      buf.push(rec);
      if (buf.length === size) {
        await flush(false);
        held = buf;
        buf = [];
      }
    }
    if (buf.length > 0) {
      await flush(false);
      held = buf;
      buf = [];
    }
    await flush(true);
    // Only now, with every batch accepted, is the window safe to skip next time.
    this.d.store.markDone(w, maxAlter);
  }

  private async *records(w: Window, mode: Mode): AsyncGenerator<EntityRecord> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      let text: string;
      try {
        text = await this.exportText(w, mode);
      } catch (e) {
        if (!(e instanceof TallyTimeout)) throw e;
        lastErr = e;
        const halves = splitWindow(w);
        if (halves === null) continue;
        // A smaller date range is the only way to ask Tally for fewer records.
        for (const h of halves) yield* this.records(h, mode);
        return;
      }
      yield* parseEntity(w.entity, (async function* () { yield Buffer.from(text, "utf8"); })());
      return;
    }
    throw lastErr;
  }

  private exportText(w: Window, mode: Mode): Promise<string> {
    const xml = buildCollectionRequest(w.entity, { company: w.company, fromDate: w.from, toDate: w.to });
    return this.d.governor.run(() => this.d.tally.send(xml), mode);
  }
}

function splitWindow(w: Window): [Window, Window] | null {
  if (w.from === undefined || w.to === undefined || w.from >= w.to) return null;
  const a = toDate(w.from).getTime();
  const b = toDate(w.to).getTime();
  const midMs = a + Math.floor((b - a) / 86_400_000 / 2) * 86_400_000;
  const mid = fmt(new Date(midMs));
  return [
    { ...w, to: mid },
    { ...w, from: fmt(new Date(midMs + 86_400_000)) },
  ];
}
