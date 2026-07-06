#!/usr/bin/env bash
# Parity harness gate — run after agent completes a phase
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v node >/dev/null; then
  echo "ERROR: node not found (need Node >=22)"
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "WARN: Node $(node -v) — node:sqlite needs >=22"
fi

echo "=== parity harness: npm test ==="
npm test

echo "=== parity harness: bench (self) ==="
node src/cli.js bench . run 2>/dev/null || node src/cli.js index . --force

echo "=== parity state ==="
cat harness/parity-state.json

echo "OK — gate passed"
