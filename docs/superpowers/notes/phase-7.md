# Phase 7 notes: Sync Center / Settings split, Welcome refinements

## Built
- `/sync` (Sync Center): agent card (plain-words state, Pause/Resume, Sync now disabled while syncing), per-company progress with the entity being read, "Tally is not open" help with the numbered steps (reuses `TallyOff`), Problems (activity outcomes grouped with plain advice), Activity log (read-only proof), company picker, then the existing health cards and sync-runs table (the "health table").
- `/settings` (new; sidebar under Platform, palette, breadcrumb; the "set a PIN" banner now links here): Sign-in PIN (set/change), Remove PIN (needs current PIN), Lock now, Backup/Restore with an unrecoverable-passphrase warning, Updates (manual-mode note), About (version, update mode, port, data folder text).
- Welcome: big-company time estimate, "Tally is slow, this is normal" note, per-company progress with entity names, Done screen "What was synced" (counts from the dashboard `entityCounts`).
- Code: `web/src/components/agent/{sync,settings}-panels.tsx` (new), `web/src/lib/agent-text.ts`, `web/src/lib/welcome-text.ts` (pure logic). `agent-panel.tsx` keeps `agentCall`, hooks and the moved panels (now exported); `AgentStatus`/`AgentSettings` removed.

## Agent edits (two, small, additive, tested)
1. `progress[guid].entity` (optional) so the site can name what is being read. Test: `agent/test/agent-api-progress.test.ts`.
2. `clear-pin` action (requires the current PIN) plus `PinStore.clear()`; there was no way to remove a PIN before. Test in `agent/test/web-server.test.ts`.
Mock agent updated to report `entity`.

## Rulings
- Company picker stays in the Sync Center (it controls what syncs); everything else the task listed moved to Settings.
- Data folder: the agent does not report its path, so About shows a plain description, not the path. Gap: add `dataDir` to the state payload if the real path is wanted.
- Done-screen counts are database-wide `entityCounts` (not per company).
- D72 remote-access card: not built.

## Known gaps
- Pre-existing: `useSyncRuns` builds `/api/sync/runs&limit=50` (no `?`) while no company is picked yet, so the first request 404s until a company loads. Not touched.
- Pre-existing eslint errors (setState in effect in welcome.tsx, agent-panel.tsx SetupBanner, dev/components).
- The mock agent can crash on ECONNRESET when a page navigates mid-request (I ran it with an uncaughtException guard preload).

## Test
`cd web && npx vitest run && npx tsc --noEmit && npx next build`; `cd agent && npx vitest run test/web-server.test.ts test/agent-api-progress.test.ts`. Run the mock (`web/MOCK.md`), open `/w/sync` in scenarios ok, syncing, tally-off, `/w/settings` with `/pin/set`.
