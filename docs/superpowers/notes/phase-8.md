# Phase 8: accessibility, narrow window, states, speed

- `web/scripts/a11y-audit.mjs` checks 24 screens with axe, light and dark, at 1366 and 1024 px. Result: `phase-8-audit.md`.
- Fixed: contrast of status colours, names for controls, scroll areas reachable by keyboard, skip link first, a `main` landmark in setup, the closed menu out of the tab order, no server/browser mismatch in a narrow window.
- States checked on the mock agent: never synced, choose companies, syncing, Tally off, Tally busy, paused, PIN lock. Keyboard only: palette, search, voucher, back.
- Not checked: the agent stopping while the site is open, printing from the keyboard, a screen reader by ear.
