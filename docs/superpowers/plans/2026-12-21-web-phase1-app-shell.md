# Web Phase 1: App Shell States Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native). Steps use checkbox syntax.

**Goal:** Every page shows one honest shell state (never synced, syncing, stale, Tally off, ok) through the freshness chip and one banner, and the sidebar shows the read-only cue.

**Architecture:** One pure function `deriveShellState` maps agent state + last sync time to a `ShellState`. The topbar chip (`Freshness`) and a banner (`StateBlock` text) both read it. No new routes; no agent change.

**Tech Stack:** Next.js 16, React 19, react-query hooks `useAgentState`, `useSyncHealth`; Phase 0 components.

**Spec:** `docs/web-design-plan.md` §5 (principles 1–3), §7.8, §10 Phase 1. Phase 0 plan: `docs/superpowers/plans/2026-12-20-web-phase0-shared-components.md`.

## Global Constraints

- Read-only site (Rule 0); no new write route. "Syncing" is a normal state, not an error.
- Reading never needs Tally: Tally-off shows the banner but the page stays usable with saved data.
- CSP `default-src 'self'`; both themes; reduced motion respected.
- Existing PIN and first-run (Welcome) redirect behaviour in `SetupBanner` is unchanged.

## Review Focus

- Agent state or health not loaded yet (undefined) shows no banner and a neutral chip, not "Never synced".
- `tally-not-found` with no sync ever → "never-synced" wins over "tally-off" (nothing to read).
- Future or garbage `lastSyncAt` never gives "stale".
- `syncing` beats `stale` (a sync is already fixing it).

---

### Task 1: `deriveShellState`

**Files:** Create `web/src/lib/shell-state.ts`; Test `web/test/shell-state.test.ts`

**Interfaces:**
- Produces: `type ShellState = "ok" | "never-synced" | "syncing" | "stale" | "tally-off"`; `deriveShellState(input: { agentState: AgentState | undefined; lastSyncAt: string | null | undefined; now?: Date }): ShellState | null` (null while `agentState` is undefined). `AgentState` is imported as a type from `@/components/agent-panel`.

- [ ] **Step 1: Failing tests:** undefined agent → `null`; `syncing` → `syncing` (even with old lastSyncAt); `choose-companies` → `never-synced`; `idle` + null → `never-synced`; `idle` + 7 h old → `stale`; `idle` + 1 h old → `ok`; `tally-not-found` + 1 h old → `tally-off`; `tally-not-found` + null → `never-synced`; `tally-busy` / `paused` + fresh → `ok`; garbage lastSyncAt → `never-synced`.
- [ ] **Step 2:** `cd web && npx vitest run test/shell-state.test.ts` → FAIL.
- [ ] **Step 3:** Implement using `freshnessLevel` from Phase 0.
- [ ] **Step 4:** Run → PASS. **Step 5:** Commit.

### Task 2: Topbar chip and shell banner

**Files:** Create `web/src/components/shell-status.tsx`; Modify `web/src/components/topbar.tsx` (replace `SyncButton` body with `<Link href="/sync">` wrapping `Freshness`), `web/src/app/(app)/layout.tsx` (add `<ShellBanner />`), `web/src/components/agent-panel.tsx` (drop the `tally-not-found` banner line from `SetupBanner`, now covered).
Test: `web/test/shell-status.test.tsx`

**Interfaces:**
- Consumes: `deriveShellState`, `Freshness`, `useAgentState`, `useSyncHealth`.
- Produces: `useShellState(): ShellState | null` (hook); `<ShellBanner />` renders nothing for `null`/`ok`; otherwise a one-line link to `/sync` with plain words: syncing "Syncing now. Numbers may be partial.", stale "Data may be out of date.", tally-off "Tally is not open. Showing data from the last sync.", never-synced "Nothing synced yet. Start in Sync Center."; `<BannerView state={ShellState} />` is the pure part used by tests.

- [ ] **Step 1: Failing tests** with `renderToStaticMarkup(<BannerView state=… />)`: each of the four states contains its sentence and an `href="/sync"`; `ok` renders empty string.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement; chip uses `lastSyncAt = health.latestRun.finished_at ?? started_at`, `syncing = state === "syncing"`. **Step 4:** run full `npx vitest run` + `npx tsc --noEmit` → PASS/clean. **Step 5:** Commit.

### Task 3: Read-only cue in sidebar

**Files:** Modify `web/src/components/sidebar.tsx`

**Interfaces:** Consumes `ReadOnlyBadge`. Produces: badge under the company switcher, hidden when the sidebar is collapsed.

- [ ] **Step 1:** Add `<ReadOnlyBadge className="px-3 pb-2" />` below the switcher block when `!effectiveCollapsed`.
- [ ] **Step 2:** `npx tsc --noEmit && npx next build` → clean. **Step 3:** Commit.

### Task 4: Real run and wrap-up

- [ ] **Step 1:** Run mock agent (`web/MOCK.md`), open the site, screenshot the shell (chip, banner when mock agent is paused/offline if reachable, read-only cue).
- [ ] **Step 2:** Update `MEMORY.md`, `WORKFLOW.md`, plan §10 (Phase 1: web shell DONE; agent-served locked/expired pages and palette scope DEFERRED). Commit and push.

## Self-review

Scope ruling: locked and expired pages are served by the agent (`agent/src/main/web/server.ts`), and palette scope needs a design call; both are split out of this plan. Lock button already exists in the sidebar footer. Review Focus lines map to Task 1 tests (undefined, never vs tally-off, garbage, syncing over stale).
