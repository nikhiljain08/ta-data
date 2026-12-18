import { useState } from "react";
import { Shell } from "./Shell";
import type { ViewModel } from "./types";

export function Connect({ vm, onConnect }: { vm: ViewModel; onConnect: (code: string) => void }) {
  // Kept in state so a rejected code stays on screen to be fixed.
  const [code, setCode] = useState("");
  return (
    <Shell step={1}>
      <h1>Connect this computer</h1>
      <p>
        On the TallySync website choose <b>Add computer</b> for your client. It shows a code. Type it here.
      </p>
      <label className="field">
        Pairing code
        <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} placeholder="K7QX-4M2P" />
      </label>
      {vm.error ? (
        <p role="alert" className="error">
          {vm.error}
        </p>
      ) : null}
      <div className="actions">
        <button type="button" className="primary" onClick={() => onConnect(code.trim())}>
          Connect
        </button>
      </div>
      <p className="hint">A code works once and expires after 15 minutes.</p>
    </Shell>
  );
}
