#!/usr/bin/env bash
# security-fix: the verify gate. Runs `node --check` on the 6 syntax-checkable files and
# `node test/parser-sync.js`. Exits non-zero on any failure. Use as the Phase-A baseline,
# after each fix (Phase G), and as the Phase-H final gate.
# NOTE: companion-preview.js is an ES module (export/await import) — `node --check` treats
# input as CommonJS, so it is intentionally excluded (matches CLAUDE.md / REVIEW_PROMPT.md).
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"   # 4 levels up to repo root
cd "$REPO_ROOT"

FILES=(sidepanel.js background.js content.js snip.js parser.worker.js changelog.js)
fail=0

echo "security-fix verify — repo: $REPO_ROOT"
echo "== node --check =="
for f in "${FILES[@]}"; do
  if err="$(node --check "$f" 2>&1)"; then
    echo "  PASS  $f"
  else
    echo "  FAIL  $f"
    printf '%s\n' "$err" | sed 's/^/        /'
    fail=1
  fi
done

echo "== parser-sync =="
if out="$(node test/parser-sync.js 2>&1)"; then
  printf '%s\n' "$out" | sed 's/^/  /'
else
  printf '%s\n' "$out" | sed 's/^/  /'
  fail=1
fi

if [ "$fail" -ne 0 ]; then
  echo "security-fix: VERIFY FAILED"
  exit 1
fi
echo "security-fix: VERIFY PASSED"
