import { useState } from "react";
import { Button } from "./ui/button";

/** Set or change the PIN that signs in to this website. Shown on the Agent page. */
export function PinPanel({ pinSet, onSave }: { pinSet: boolean; onSave: (pin: string, current: string) => Promise<string | null> }) {
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const valid = /^\d{4,12}$/.test(pin) && pin === again && (!pinSet || current !== "");
  return (
    <section aria-label="Sign-in PIN">
      <h2>Sign-in PIN</h2>
      <p>{pinSet ? "Opening this website asks for your PIN. You can change it here." : "Set a PIN so only you can open this website on this computer."}</p>
      <div className="grid max-w-72 gap-3">
        {pinSet && (
          <label className="field">Current PIN<input type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        )}
        <label className="field">New PIN (4 to 12 digits)<input type="password" inputMode="numeric" autoComplete="new-password" maxLength={12} value={pin} onChange={(e) => setPin(e.target.value)} /></label>
        <label className="field">New PIN again<input type="password" inputMode="numeric" autoComplete="new-password" maxLength={12} value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        <div>
          <Button
            disabled={!valid}
            onClick={() =>
              void onSave(pin, current).then((err) => {
                setMsg(err === null ? { ok: true, text: "PIN saved." } : { ok: false, text: err });
                if (err === null) {
                  setCurrent("");
                  setPin("");
                  setAgain("");
                }
              })
            }
          >
            {pinSet ? "Change PIN" : "Set PIN"}
          </Button>
        </div>
        {msg !== null && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "hint" : "error"}>{msg.text}</p>}
      </div>
    </section>
  );
}
