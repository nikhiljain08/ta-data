#!/usr/bin/env bash
# Local release for ta-data (v1 Python agent + v2 agent/ project).
# Default is a DRY RUN: checks (+ Windows build when run on Windows). Nothing is pushed.
#   scripts/release.sh                 checks (+ build + zip + sha256 on Windows/Git Bash)
#   scripts/release.sh --tag           also create and push tag agent-v<version> (asks first)
#   --yes  skip the questions     --allow-branch  skip the "must be on main" check
#   --skip-v1  skip the Python checks     --skip-v2  skip the agent/ (Node) checks
# RULE 0: a release never connects to, installs into, or changes Tally. install.ps1 is for the
# customer's PC and is shipped in the zip, never run here.
# The v2 Electron installer is built by CI on tag agent-v* (.github/workflows/agent.yml), not here; this script builds only the v1 bundle.
set -euo pipefail
cd "$(dirname "$0")/.."

TAG=0 YES=0 ALLOW_BRANCH=0 V1=1 V2=1
for a in "$@"; do case "$a" in
  --tag) TAG=1;; --yes) YES=1;; --allow-branch) ALLOW_BRANCH=1;; --skip-v1) V1=0;; --skip-v2) V2=0;;
  -h|--help) sed -n '2,11p' "$0"; exit 0;;
  *) echo "unknown option: $a" >&2; exit 2;; esac; done

say() { printf '\n== %s\n' "$*"; }
ask() { [ "$YES" = 1 ] && return 0; read -r -p "$1 [y/N] " r; [ "$r" = y ] || [ "$r" = Y ]; }
need() { command -v "$1" >/dev/null || { echo "missing tool: $1" >&2; exit 1; }; }
IS_WIN=0; case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) IS_WIN=1;; esac

need git
VERSION=$(sed -n 's/^version *= *"\(.*\)"/\1/p' pyproject.toml | head -1)
[ -n "$VERSION" ] || { echo "cannot read version from pyproject.toml" >&2; exit 1; }

say "Git state"
BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$ALLOW_BRANCH" = 0 ] && [ "$BRANCH" != main ]; then echo "on '$BRANCH', not main (use --allow-branch to override)" >&2; exit 1; fi
[ -z "$(git status --porcelain)" ] || { echo "working tree is not clean" >&2; exit 1; }
git fetch -q origin main
if [ "$BRANCH" = main ] && [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  echo "local main differs from origin/main; pull or push first" >&2; exit 1; fi

if [ "$V1" = 1 ]; then
  say "v1 checks (Python)"
  PY=python; [ -x .venv/Scripts/python.exe ] && PY=.venv/Scripts/python.exe; [ -x .venv/bin/python ] && PY=.venv/bin/python
  "$PY" -m pytest tests/unit --no-cov -q
  "$PY" -m ruff check app
  "$PY" -m mypy app
fi

if [ "$V2" = 1 ]; then
  say "v2 checks (agent/)"
  need npm
  (cd agent && npm ci && npx vitest run && npx tsc --noEmit)
fi

if [ "$IS_WIN" = 1 ] && [ "$V1" = 1 ]; then
  say "Build v1 bundle (PyInstaller)"
  "$PY" -m PyInstaller --noconfirm tallysync.spec
  rm -rf release && mkdir -p release
  ZIP="release/tallysync-$VERSION.zip"
  powershell.exe -NoProfile -Command "Compress-Archive -Force -Path 'dist/tallysync','install.ps1','config.yaml' -DestinationPath '$ZIP'"
  (cd release && sha256sum "tallysync-$VERSION.zip" > "tallysync-$VERSION.zip.sha256")
  ls -l release
else
  say "Skipping bundle build (needs Windows + PyInstaller). Checks only."
fi

if [ "$TAG" = 1 ]; then
  say "Tag agent-v$VERSION"
  git rev-parse -q --verify "refs/tags/agent-v$VERSION" >/dev/null && { echo "tag agent-v$VERSION already exists" >&2; exit 1; }
  ask "Create and push tag agent-v$VERSION from $(git rev-parse --short HEAD)?" || { echo "skipped"; exit 0; }
  git tag -a "agent-v$VERSION" -m "TallySync agent v$VERSION"
  git push origin "agent-v$VERSION"
fi
say "Done (v$VERSION)"
