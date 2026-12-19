import { useState } from "react";

/** Every company TallyPrime has open, with the ones being synced ticked. Saving tells the agent the new list. */
export function CompanyPicker({
  all,
  selected,
  onSave,
}: {
  all: { guid: string; name: string }[];
  selected: string[];
  onSave: (guids: string[]) => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set(selected));
  const toggle = (g: string): void =>
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(g)) n.add(g);
      return n;
    });
  const same = picked.size === selected.length && selected.every((g) => picked.has(g));
  return (
    <section aria-label="Companies">
      <h2>Companies in Tally</h2>
      <p>Tick the companies to sync. A newly ticked company starts its first sync right away.</p>
      <ul className="companies">
        {all.map((c) => (
          <li key={c.guid}>
            <label>
              <input type="checkbox" checked={picked.has(c.guid)} onChange={() => toggle(c.guid)} />
              <span className="name">{c.name}</span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" disabled={same || picked.size === 0} onClick={() => onSave([...picked])}>
        Save companies
      </button>
    </section>
  );
}
