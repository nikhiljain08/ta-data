# Web Phase 8: Accessibility, Narrow Window, Empty/Error Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native). Steps use checkbox syntax.

**Goal:** Every screen works by keyboard and screen reader, fits a 1024 px-wide window, and shows a plain message for empty, loading and error states.

**Architecture:** One audit script (Playwright + axe-core) runs over all routes on the mock agent in both themes and two widths, and writes a report. Fixes go in shared components first (table, tabs, palette, banner), then page by page. No new features.

**Tech Stack:** Playwright (pre-installed chromium), `@axe-core/playwright` (dev dependency), vitest.

**Spec:** `docs/web-design-plan.md` §2 rule 9, §8 (accessibility), §10 Phase 8.

## Global Constraints

- WCAG AA contrast in light and dark; visible focus ring on every control.
- Tables: header cells `scope="col"`, sortable headers are buttons with `aria-sort`; rows with links reachable by Tab.
- Palette: `role="dialog"`, focus trap, Escape closes, focus returns to the opener.
- Sync progress and banners in `aria-live="polite"`.
- Every input has a label; icon-only buttons have `aria-label`.
- Window widths to pass: 1024 and 1366. Below 1024 the sidebar collapses (no horizontal page scroll).
- Print stays as in Phase 3.

## Review Focus

- Keyboard-only run: open palette, search, open voucher, print, back, with no mouse.
- Long party name (80 chars) and long narration do not break table layout at 1024.
- Dark theme: Dr/Cr and warning colours still pass contrast.
- Error from agent (scenario `tally-off`, killed agent) shows plain words and a retry, not a blank page.
- Reduced motion setting stops chart and page animations.

---

### Task 1: Audit harness

**Files:** Create `web/scripts/a11y-audit.js`; Modify `web/package.json` (dev dep + `npm run audit`)

- [ ] Script: start against a running mock agent (URL arg), sign in via `/open`, visit all routes (list from sidebar plus one voucher, ledger, stock item, PO), run axe in light and dark at 1366 and 1024, write `docs/superpowers/notes/phase-8-audit.md` (violations by route and rule).
- [ ] Run once; commit the baseline report.

### Task 2: Shared components

**Files:** Modify `web/src/components/ui/*` (table, tabs, state-block, kpi-card), `command-palette.tsx`, `shell-status.tsx`, `topbar.tsx`, `sidebar.tsx`; Test `web/test/a11y-markup.test.tsx`

- [ ] Tests (`renderToStaticMarkup`): table header has `scope`, sortable header has `aria-sort`, banner has `aria-live`, icon buttons have `aria-label`, palette has `role="dialog"`.
- [ ] Red, fix, green. Commit.
- [ ] Focus ring token in `globals.css`, check contrast of `--muted-foreground`, Dr/Cr and warning colours in both themes; adjust tokens only if axe fails.

### Task 3: Narrow window

**Files:** Modify `layout.tsx`, `sidebar.tsx`, list/detail pages as the audit shows

- [ ] At < 1100 px: sidebar becomes an icon rail (labels via `title`/tooltip); wide tables scroll inside their own container, not the page; KPI grid goes 2 columns.
- [ ] Screenshots at 1024 of Dashboard, Vouchers, Voucher, Ledger, Reports; look at each. Commit.

### Task 4: Empty, loading and error pass

**Files:** pages found by audit

- [ ] For each page, set scenarios `never`, `tally-off`, `paused`, and stop the agent: each shows `StateBlock` with plain words and the next step. Fix gaps.
- [ ] Respect `prefers-reduced-motion` in framer-motion wrappers and recharts animation.
- [ ] Commit.

### Task 5: Keyboard run and re-audit

- [ ] Do the keyboard-only run from Review Focus with Playwright (`page.keyboard` only). Pass = reaches printed voucher.
- [ ] Re-run audit. Pass = zero serious/critical axe violations on all routes. Record remaining minor ones in the notes file.
- [ ] Commit; notes to `docs/superpowers/notes/phase-8.md`.
