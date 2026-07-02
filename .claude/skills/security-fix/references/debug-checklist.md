# DEBUG / correctness checklist (Agent 1)

Audit for real bugs — MV3 lifecycle, async correctness, races, leaks, cross-file drift.
Read `CLAUDE.md` + `invariants.md` first. **Do not invent issues** — mark items clean when
they are. Cite `file:line`. Focus files: `background.js`, `sidepanel.js`, `content.js`,
`snip.js`. Line numbers are hints — locate by name.

## 1. MV3 service-worker lifecycle (`background.js`)
- `ensurePanelBehavior()` (≈L103) is re-established on **both** `onInstalled` and `onStartup`
  (a plain browser restart re-spawns the SW without `onInstalled`). Confirm `onStartup`
  re-does `setPanelBehavior` + content-script re-injection.
- `migrateSecretsToEncrypted()` (≈L1738) runs **only** on `onInstalled` reason `install`/`update`
  — never on `onStartup` (would thrash storage every restart).
- Content-script re-injection fires a `dev-companion-teardown` so an orphan instance stands down.
- No reliance on top-level SW state surviving a restart except via `chrome.storage.*`. Flag any
  module-scope variable expected to persist across SW suspension (e.g. `snip_tab` must live in
  `storage.session`, not a JS var).
- `getMasterKey()` (≈L1658) memo is **cleared on rejection** (a transient IDB error must not
  brick crypto for the SW's life).

## 2. Async & message-channel correctness
- **Every async `chrome.runtime.onMessage` handler that responds must `return true`** (keep the
  channel open) — a missing `return true` closes it before `sendResponse`, hanging the panel.
  Enumerate each branch; flag any async path that responds without it.
- The `AI_STREAM` port `onMessage` (ANALYZE) resolves provider/model/key/authToken **inside**
  the single try/catch so one rejection can't leave the panel skeleton spinning forever
  (the `authToken`-declared-outside-try shape). Confirm no `await` before the try that can throw
  unguarded.
- `streamProvider` (≈L1115): the reader is cancelled in a `finally`; a throw mid-stream still
  posts a typed `ERROR` and keeps partial text.
- `runOneShot` (≈L642) and `generateImage` (≈L1045) each resolve to a typed result, never leave a
  `sendResponse` uncalled on the error path.

## 3. Race conditions & ordering
- `chatEpoch` (`sidepanel.js` ≈L174) is snapshotted before every async one-shot and re-checked
  after: `generateImageInChat` (≈L2763) **drops** its result if the epoch changed (chat cleared/
  edited mid-flight). Confirm the snapshot-then-compare is present and correct.
- `doClearChat` (≈L3272) and `truncateFromUserBubble` (≈L2926) bump the epoch.
- `restoringChat`/`booted` (≈L273/L268) gate animations so restore is instant, not animated, and
  the placeholder doesn't fade on first paint.
- Edit-and-resend and fresh send both funnel through **one** `sendTurn` (≈L2703) → `runAnalysis`
  (≈L3003); confirm no divergent second code path.
- Storage read-modify-write goes through `withLock` (≈L562) — see the perf checklist for the
  lost-write angle; here confirm **every** mutator of `snippets`/`pinned_snippets`/`usage_stats`
  is inside a lock.

## 4. Listener / port / timer leaks
- `content.js`: all listeners registered under one `AbortController` (≈L41 region); `pagehide`/
  bfcache teardown; `safeSend` (≈L106) guards "Extension context invalidated". Confirm no
  `addEventListener` escapes the controller and no per-keystroke handler is added repeatedly.
- `sidepanel.js` `cleanupPort` (≈L3254) is idempotent and called before any reconnect; the
  `PING` heartbeat `clearInterval` fires on disconnect; `cancelAnimationFrame`/`clearTimeout`
  run on `STREAM_END` and when the idle watchdog trips.
- `fetchWithRetry` (≈L1409): the abort-relay listener added to the caller's signal is **removed
  before the next retry attempt** so listeners don't accumulate across 5xx retries.
- `snip.js`: the overlay removes its own listeners on release/cancel; validates `sender.id`.

## 5. Cross-file enum drift (grep and diff)
Confirm the three mirrored enums are identical across files:
```
grep -nE "github-pr|github-code|logs|ticket|generic" content.js background.js sidepanel.js
grep -noE "anthropic|openai|gemini|deepseek" background.js sidepanel.js | sort -u
grep -nE "detailed|minimal|tutor|uiux|security" background.js sidepanel.js
```
Flag any mode/provider/tone present in one file's set but missing from another (would route or
label wrong). Cross-ref `VALID_MODES` (bg ≈L224), `detectMode` (content ≈L344),
`detectModeFromUrl` (bg ≈L2334), `PROVIDERS` (bg ≈L49), `MODELS` (panel ≈L185),
`TONE_PROMPTS` (bg ≈L1533), `TONES` (panel ≈L246).

## 6. DOM null-safety & restore path
- Panel `querySelector`/`getElementById` results used without a guard where the element can be
  absent (e.g. a settings control only present in one view). Flag unguarded deref.
- `persistChat` (≈L3303) restore validates stored image strings with `isImageDataUrl` before
  building `<img>`; malformed records don't throw and abort the whole restore.
- Restored records with missing fields degrade gracefully (no `undefined.foo`).

## 7. What to explicitly clear (report as clean if true)
Message-channel `return true` coverage · single-catch port handler · chatEpoch orphan-drop ·
AbortController teardown in content.js · withLock coverage of all ledger writes · fetchWithRetry
listener cleanup · enum parity across the three files.
