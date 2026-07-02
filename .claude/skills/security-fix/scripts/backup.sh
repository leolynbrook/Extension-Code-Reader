#!/usr/bin/env bash
# security-fix: timestamped backup of the extension tree.
# This repo is NOT under version control, so this is the rollback safety net that MUST run
# before any edit. Copies the whole tree to a sibling dir, excluding vendor/ (1.27MB of
# unchanging Three.js) and .git/. Prints the backup path (restore a file with: cp <bak>/<file> .).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# scripts/ -> security-fix/ -> skills/ -> .claude/ -> repo root  (4 levels up)
REPO_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
REPO_NAME="$(basename "$REPO_ROOT")"
STAMP="$(date +%Y%m%d-%H%M%S)"
DEST="$(dirname "$REPO_ROOT")/${REPO_NAME}.bak-${STAMP}"

echo "security-fix backup"
echo "  source: $REPO_ROOT"
echo "  dest:   $DEST"

if command -v rsync >/dev/null 2>&1; then
  rsync -a --exclude='.git/' --exclude='vendor/' --exclude='*.bak-*/' "$REPO_ROOT/" "$DEST/"
else
  mkdir -p "$DEST"
  ( cd "$REPO_ROOT" && \
    find . -mindepth 1 -maxdepth 1 ! -name '.git' ! -name 'vendor' \
      -exec cp -a {} "$DEST/" \; )
fi

echo "security-fix: backup complete -> $DEST"
