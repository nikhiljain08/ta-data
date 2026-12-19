"use client";

import { useState } from "react";
import { Copy, X } from "lucide-react";

type Result = { token?: string; error?: string };

export function InviteDialog({
  orgId,
  canInvite,
  invite,
  origin,
}: {
  orgId: string;
  canInvite: boolean;
  invite: (orgId: string, email: string, role: "accountant" | "member") => Promise<Result>;
  origin: string;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"accountant" | "member">("accountant");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  if (!canInvite) return null;

  const close = () => {
    setOpen(false);
    setEmail("");
    setError(null);
    setLink(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await invite(orgId, email, role);
    setBusy(false);
    if (res.token) setLink(`${origin}/invite/${res.token}`);
    else setError(res.error ?? "Could not create the invite");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="px-2.5 py-1 rounded-md bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
      >
        Invite person
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div role="dialog" aria-label="Invite person" className="w-full max-w-sm rounded-xl bg-card border border-border p-5">
            <div className="flex items-start justify-between">
              <h2 className="text-base font-semibold text-foreground">Invite a person</h2>
              <button type="button" onClick={close} aria-label="Close" className="p-1 text-muted-foreground cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            {link ? (
              <div className="mt-4 space-y-2">
                <p className="text-xs text-muted-foreground">
                  Send this link to {email}. This is the only time it is shown. It works for that email and expires in
                  7 days.
                </p>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={link}
                    aria-label="Invite link"
                    className="flex-1 min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard?.writeText(link)}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 text-xs cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-4 space-y-3">
                <div>
                  <label htmlFor="invite-email" className="text-xs font-medium text-foreground block mb-1">
                    Email
                  </label>
                  <input
                    id="invite-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="invite-role" className="text-xs font-medium text-foreground block mb-1">
                    Role
                  </label>
                  <select
                    id="invite-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as "accountant" | "member")}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  >
                    <option value="accountant">Accountant (can add computers)</option>
                    <option value="member">Member (read only)</option>
                  </select>
                </div>
                {error && <p className="text-xs text-danger">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-md bg-primary text-primary-foreground py-2 text-sm font-medium cursor-pointer disabled:opacity-60"
                >
                  Create invite link
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
