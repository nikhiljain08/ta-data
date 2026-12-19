// Pure planning for check-update: which components to upgrade, in what order, with compatible versions only.
export type Row = {
  component: string;
  version: string;
  storage_path: string;
  size_bytes: number;
  sha256: string;
  signature: string;
  key_id: string;
  requires: Record<string, string>;
  provides: Record<string, number>;
  notes: string;
};

export const ORDER = ["runtime", "agent", "web"] as const;
export type Installed = Partial<Record<(typeof ORDER)[number], string | null>>;

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

export function parseVersion(v: string): [number, number, number, string] | null {
  const m = SEMVER.exec(v);
  return m === null ? null : [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ?? ""];
}

/** Negative, zero or positive. A pre-release sorts below its release. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (x === null || y === null) throw new Error("not a version");
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] as number) - (y[i] as number);
  if (x[3] === y[3]) return 0;
  if (x[3] === "") return 1;
  if (y[3] === "") return -1;
  return x[3] < y[3] ? -1 : 1;
}

/** Constraint forms: ">=3", ">3", "<=3", "<3", "=3". */
export function satisfies(have: number | undefined, constraint: string): boolean {
  const m = /^(>=|<=|>|<|=)\s*(\d+)$/.exec(constraint);
  if (m === null || have === undefined) return false;
  const n = Number(m[2]);
  switch (m[1]) {
    case ">=": return have >= n;
    case "<=": return have <= n;
    case ">": return have > n;
    case "<": return have < n;
    default: return have === n;
  }
}

export interface Plan {
  plan: Row[];
  heldBack: { component: string; version: string; reason: string }[];
}

export function resolve(catalog: Row[], installed: Installed): Plan {
  const by = new Map<string, Row[]>();
  for (const r of catalog) {
    if (parseVersion(r.version) === null) continue;
    by.set(r.component, [...(by.get(r.component) ?? []), r]);
  }
  for (const rows of by.values()) rows.sort((a, b) => compareVersions(b.version, a.version));

  // Start from the newest of everything; step a component down while its requirements are not met by the final set.
  const pick = new Map<string, Row | null>();
  for (const c of ORDER) pick.set(c, by.get(c)?.[0] ?? null);
  const provided = (): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const c of ORDER) {
      const chosen = pick.get(c) ?? null;
      const inst = installed[c];
      const row = chosen ?? (inst ? by.get(c)?.find((r) => r.version === inst) ?? null : null);
      Object.assign(out, row?.provides ?? {});
    }
    return out;
  };
  const failing = (row: Row, have: Record<string, number>): string | null => {
    for (const [cap, want] of Object.entries(row.requires)) if (!satisfies(have[cap], want)) return `needs ${cap} ${want}`;
    return null;
  };
  const reasons = new Map<string, string>();
  for (let guard = 0; guard < 50; guard++) {
    const have = provided();
    let changed = false;
    for (const c of ORDER) {
      const chosen = pick.get(c) ?? null;
      if (chosen === null) continue;
      const why = failing(chosen, have);
      if (why === null) continue;
      const rows = by.get(c) ?? [];
      const next = rows.slice(rows.indexOf(chosen) + 1).find((r) => failing(r, have) === null) ?? null;
      reasons.set(c, `${chosen.version} ${why}`);
      pick.set(c, next);
      changed = true;
    }
    if (!changed) break;
  }

  const plan: Row[] = [];
  const heldBack: Plan["heldBack"] = [];
  for (const c of ORDER) {
    const chosen = pick.get(c) ?? null;
    const newest = by.get(c)?.[0] ?? null;
    const inst = installed[c] ?? null;
    if (chosen !== null && (inst === null || inst === undefined || compareVersions(chosen.version, inst) > 0)) plan.push(chosen);
    if (newest !== null && chosen !== newest && (inst === null || inst === undefined || compareVersions(newest.version, inst) > 0)) {
      heldBack.push({ component: c, version: newest.version, reason: reasons.get(c) ?? "not compatible yet" });
    }
  }
  return { plan, heldBack };
}
