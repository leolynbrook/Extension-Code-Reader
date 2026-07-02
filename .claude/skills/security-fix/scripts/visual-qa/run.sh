#!/usr/bin/env bash
# security-fix visual-qa: render sidepanel.html headless with chrome.* stubbed, screenshot it,
# and surface any console errors. This is a PAINTS-WITHOUT-THROWING smoke test only — Chrome
# cannot screenshot a real side panel, so the panel is rendered as an ordinary page. Best-effort
# and environment-dependent (file:// workers/ES modules may be limited). Streaming, OAuth, and
# image gen still belong in the report's "could not verify statically" section.
# Usage: run.sh [output.png]
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# visual-qa/ -> scripts/ -> security-fix/ -> skills/ -> .claude/ -> repo root  (5 levels up)
REPO_ROOT="$(cd "$SCRIPT_DIR/../../../../.." && pwd)"
OUT="${1:-$REPO_ROOT/.security-fix-panel.png}"
HARNESS="$REPO_ROOT/.security-fix-harness.html"
LOG="$(mktemp)"
STUB_TAG='<script src="./.claude/skills/security-fix/scripts/visual-qa/chrome-stubs.js"></script>'

CHROME=""
for c in google-chrome google-chrome-stable chromium-browser chromium; do
  if command -v "$c" >/dev/null 2>&1; then CHROME="$c"; break; fi
done
if [ -z "$CHROME" ]; then
  echo "security-fix visual-qa: no Chrome/Chromium on PATH — skipping (this is opt-in)."; rm -f "$LOG"; exit 0
fi
if [ ! -f "$REPO_ROOT/sidepanel.html" ]; then
  echo "security-fix visual-qa: sidepanel.html not found at repo root — skipping."; rm -f "$LOG"; exit 0
fi

# Inject the stub as the first child of <head> so chrome.* exists before sidepanel.js runs.
awk -v tag="$STUB_TAG" '
  { print }
  !injected && tolower($0) ~ /<head>/ { print "  " tag; injected=1 }
' "$REPO_ROOT/sidepanel.html" > "$HARNESS"
# Fallback if the markup had no standalone <head> line.
if ! grep -q "chrome-stubs.js" "$HARNESS"; then
  { printf '%s\n' "$STUB_TAG"; cat "$REPO_ROOT/sidepanel.html"; } > "$HARNESS"
fi

echo "security-fix visual-qa: rendering with $CHROME -> $OUT"
"$CHROME" --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=420,900 --virtual-time-budget=5000 \
  --screenshot="$OUT" --enable-logging=stderr --v=0 \
  "file://$HARNESS" >"$LOG" 2>&1 || true

rm -f "$HARNESS"

echo "== console errors (filtered) =="
grep -iE "error|exception|uncaught|refused|violat|csp" "$LOG" \
  | grep -viE "GPU|gpu|sandbox|DevTools|Fontconfig|dbus|GL |gl_|Vulkan|SwiftShader|registration|Failed to load resource" \
  || echo "  (none)"
rm -f "$LOG"

if [ -f "$OUT" ]; then
  echo "security-fix visual-qa: screenshot written -> $OUT  (inspect it for a broken paint)"
else
  echo "security-fix visual-qa: no screenshot produced — see errors above."
fi
