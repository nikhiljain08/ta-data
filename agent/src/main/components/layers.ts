import type { WebRunner } from "../web/web-runner";
import type { PlanItem } from "./check";
import { dropSavedData } from "./launch";
import type { ComponentStore, Versions } from "./store";

export interface LayersOptions {
  store: ComponentStore;
  web: WebRunner;
  /** The version of the agent code that is running. */
  agentVersion: string;
  shippedWeb: { version: string; dir: string };
  dataDir: string;
  /** True between two writes. */
  canRestart: () => boolean;
  /** Closes everything and starts the app again. */
  restart: () => Promise<void>;
  wait?: (ms: number) => Promise<void>;
}

/** Puts downloaded layers to use: the website at once, the agent with a restart between two writes. */
export class Layers {
  constructor(private readonly o: LayersOptions) {}

  private get onTrial(): boolean {
    return this.o.store.state().trial?.version === this.o.agentVersion;
  }

  /** Starts the newest website that works, then says that this agent works too. */
  async start(): Promise<void> {
    const { store, web, shippedWeb } = this.o;
    const list = store.candidates("web", shippedWeb.version).map((version) => ({ version, dir: store.dir("web", version) }));
    const ok = await web.startFirst([...list, shippedWeb], (c) => {
      if (c !== shippedWeb) store.reject("web", c.version);
    });
    if (!this.onTrial) return;
    if (ok) {
      store.endTrial();
      dropSavedData(this.o.dataDir);
    } else await this.giveUp();
  }

  /** This new agent does not work here: go back now instead of waiting for the user to start the app again. */
  async giveUp(): Promise<boolean> {
    if (!this.onTrial) return false;
    this.o.store.failTrial();
    await this.o.restart();
    return true;
  }

  /** For applyPlan: throwing undoes the activation. */
  async afterActivate(applied: PlanItem[], before: Versions): Promise<void> {
    const agent = applied.find((p) => p.component === "agent");
    if (agent !== undefined) {
      // A website that comes along may need the new agent, so both start together after the restart.
      this.o.store.beginTrial(agent.version, before);
      return;
    }
    const web = applied.find((p) => p.component === "web");
    if (web !== undefined) await this.o.web.switchTo({ version: web.version, dir: this.o.store.dir("web", web.version) });
  }

  /** After the plan is applied. The page gets a moment to show the message before the restart. */
  async finish(applied: PlanItem[]): Promise<void> {
    if (!applied.some((p) => p.component === "agent")) return;
    const wait = this.o.wait ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
    await wait(3_000);
    while (!this.o.canRestart()) await wait(200);
    await this.o.restart();
  }
}
