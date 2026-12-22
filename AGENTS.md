# AGENTS.md — rules for any new agent (ta-data)

Standing rules. Read this file fully before touching anything.

## Read first
1. `CLAUDE.md` (project status, conventions, cross-repo map)
2. `MEMORY.md` (what the code does, findings, open gaps)
3. `DECISIONS.md` (D1-D17, do not revisit without the owner)
4. `WORKFLOW.md` (how work runs, fixes log, commands)

## Rule 0 — zero tolerance (Tally data is never touched, one exception: Excel import)
Nothing in this product may change, write to, or disturb the accountant's Tally data, except the Excel import, `agent/src/import/` (D81, D83).

The Excel import (website page Import) may send `TALLYREQUEST=Import` only when:
- it creates ledgers and vouchers from the user's Excel file; no alter or delete;
- the user has seen a preview and typed the company name to confirm;
- it has its own send code. `guard.ts` and `TallyClient` are not changed or used to write;
- it goes through the same governor queue as sync, so Tally gets one request at a time;
- it is asked for by a signed-in browser on this computer (never the bearer token, never a remote device);
- it is developed and tested on a dummy company only.

Everything else stays read-only:
- The agent sends only `TALLYREQUEST=Export` (v1 templates in `app/xml/` use `Export Data`).
- No commands table. No write-back outside `agent/src/import/` (D5, D81, D83). The AI feature is read-only and never touches Tally.
- Never touch Tally files, `tally.ini` or the Tally folder.
- Any new request type needs the owner's approval first.

## Keep docs current
- After every result (code change, finding, decision, fix, pull/merge), update `MEMORY.md`, `DECISIONS.md` and `WORKFLOW.md` in the same change.
- Stale docs are a defect.

## Cross-repo contracts
- Before changing a table, column or Tally XML field: grep the other repos (`ta-dashboard`) and list what breaks. See the map in `CLAUDE.md`.
- The dashboard only reads, so a rename or drop here breaks it silently at runtime.

## Verify before claiming done
- Run tests and lint (commands below). Report failures honestly. Never say "passing" without running.

## Git
- Work on branch `claude/amazing-keller-oskdw2`. Do not push elsewhere.
- Open PRs only when the user asks.
- No secrets in commits (`.env`, keys, DB URLs).
- Do not commit or push unless asked.

## Communication
- Short, simple English. No filler.

## Repo-specific rules (ta-data, v1 Windows agent)
| Item | Rule |
|---|---|
| Python | 3.14 on Windows (pyproject allows >=3.12). Venv `.venv/` |
| Test | `.venv\Scripts\pytest tests\unit\ --no-cov -v` |
| Lint | `.venv\Scripts\ruff check --fix app\` then `ruff format app\` |
| Types | `mypy --strict` must pass |
| Style | `from __future__ import annotations`; comments only for WHY; loguru key=value logging |
| XML parsing | `lxml.iterparse` streaming only. Never load full XML into memory |
| HTTP tests | Use `MockTallyServer` (real TCP). No `responses` mocking for HTTP |
| Module pace | One module at a time; tests + clean lint before the next |
| Schema | v1 Alembic 0001-0003 in `app/database/migrations/versions/` stays for the v1 agent (D16) |
| Layout | `app/{client,xml,parser,models,database,repositories,sync,services,scheduler,api,windows_service,config,logging,tally_sdk}`, tests in `tests/unit/` |
