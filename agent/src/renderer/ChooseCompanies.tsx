import { useState } from "react";
import { Shell } from "./Shell";
import type { ViewModel } from "./types";

export function ChooseCompanies({ vm, onChoose }: { vm: ViewModel; onChoose: (guids: string[]) => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const toggle = (guid: string): void =>
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(guid)) n.add(guid);
      return n;
    });
  const n = picked.size;
  return (
    <Shell step={2}>
      <span className="chip ok">Tally found</span>
      <h1>Choose companies to sync</h1>
      <p>Pick the companies to send to the website. You can change this later.</p>
      <ul className="companies">
        {vm.companies.map((c) => (
          <li key={c.guid}>
            <label>
              <input type="checkbox" checked={picked.has(c.guid)} onChange={() => toggle(c.guid)} />
              <span className="name">{c.name}</span>
            </label>
            <span className="muted">{c.status}</span>
          </li>
        ))}
      </ul>
      <p className="hint">The first sync can take several minutes. You can close this window; it keeps running in the tray.</p>
      <div className="actions">
        <button type="button" className="primary" disabled={n === 0} onClick={() => onChoose([...picked])}>
          {n === 0 ? "Start sync" : `Start sync for ${n} ${n === 1 ? "company" : "companies"}`}
        </button>
      </div>
    </Shell>
  );
}
