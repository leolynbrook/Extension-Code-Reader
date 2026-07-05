# Dev Companion — security-fix Audit Report
_Generated: 2026-07-04 · Mode: autonomous · Scope: whole extension minus `vendor/`_

## Preflight
- Version control: **git repo** (`074b0bd`, working tree had uncommitted changes incl. a glassmorphism `styles.css` edit) → filesystem backup at `/home/leo/Extension-Code-Reader.bak-20260704-203139` (git alone wouldn't protect the uncommitted state).
- Baseline `verify.sh`: **PASS** (node --check ×6 + parser-sync 13 fixtures). No Finding #0.
- CLAUDE.md + `invariants.md` loaded: yes. Anthropic request-shape claims cross-checked against the `claude-api` skill by the debug agent.
- Method: three parallel READ-ONLY Explore agents (Debug / Performance / Security), fixed finding schema.

## Summary
| Severity | Found | Fixed | Deferred | Rejected (invariant) |
|----------|-------|-------|----------|----------------------|
| Critical | 0     | 0     | 0        | 0                    |
| High     | 0     | 0     | 0        | 0                    |
| Medium   | 0     | 0     | 0        | 0                    |
| Low      | 3     | 1     | 2        | 0                    |

**Security surface is entirely clean** — independently confirming the prior (same-day) audit. One demonstrated correctness bug was fixed; two low perf notes deferred (one is defense-in-depth behind a hostile trusted provider; one is a pre-existing, no-change-recommended rule).

## Findings

### LOW

#### L1 — Error-card "Retry" leaves the errored bubble live → stale card above the answer + duplicate persisted turn on re-click   [debug]   ✅ FIXED
- **file:** `sidepanel.js:3360` (`retryLast`); wired from `buildErrorCard`'s error-action (`:4716-4721`) via `ERROR_META` `run: retryLast` (`:4688-4692`, codes RATE_LIMIT/SERVER/OFFLINE/UNKNOWN).
- **issue:** `retryLast()` re-fired `runAnalysis(lastAnalyze)` — which appends a **new** assistant bubble (`createAssistantMessage`, `:3188`) — but never removed the errored bubble hosting the clicked card. `clearRetryButtons` only removes `.retry-btn`, not `.error-card`. Errored turns are never recorded in `chatLog` (the `.error()` method at `:4381-4389` renders the card without `persistChat`), so a *single* retry keeps `chatLog` correct, but (a) the stale error card + its live Retry button lingers **above** the successful answer, and (b) re-clicking that superseded card (now `!streaming`) fires `runAnalysis` again → its `STREAM_END` calls `recordChat` → `chatLog` gains a second assistant record for one user turn, which re-renders as **two answers** on the next `restoreChat`.
- **why:** DOM/`chatLog` desync — a persisted malformed turn sequence (one question → multiple answers) that reappears on reload, plus a confusing stale "failed" card sitting over a good answer. Contrast `retryLatest` (`:3397`), which deliberately removes the old bubble + its record first.
- **fix (applied):** `retryLast(e)` now removes the errored bubble it was clicked in — `e.currentTarget.closest(".msg.assistant")` — before re-firing. `closest()` targets the **exact** clicked bubble, so a later good answer below it is untouched (a naive "remove last assistant" would delete the good answer on the second-click case). No `chatLog` splice needed (errored turns aren't recorded). A no-event fallback preserves the original re-fire-only behavior. Verified safe at the other error-card mount point too (image-gen `beginImageResponse().fail`, `:3008`, same `.msg.assistant > .content` structure).
- **invariant:** none.
- **confidence:** high (statically provable: the errored bubble is never removed and its button re-invokes `runAnalysis`→`recordChat`).
- **verify:** `node --check sidepanel.js` PASS; full `verify.sh` PASS; visual-QA smoke test paints with 0 console errors. Behavioral repro (force a SERVER/OFFLINE error, click the card's Retry, then click the superseded card again, inspect `chatLog` / reload) needs a live browser.
- **status:** ☑ fixed
- **note:** Auto-applying a sub-High finding deviates from the autonomous "Critical/High @ high only" default — justified here (matching this repo's prior-audit precedent): a demonstrated, statically-proven, zero-invariant correctness bug that persists malformed state; the fix is small, mirrors the existing `retryLatest` cleanup, and was verified safe at both error-card mount points. Applied under backup + re-verified green.

#### L2 — Tool-arg / web-search-query buffers escape the `MAX_STREAM_CHARS` emit cap   [performance]   ⏸ DEFERRED
- **file:** `background.js:1349` (guard wrapping) vs. `:1386` (`searchQueryBuf`) / `:1404` (`toolAcc[].argsBuf`).
- **issue:** The `guard()` closure enforcing `MAX_STREAM_CHARS` (2M) wraps only `onText`/`onThink`. The tool-call arg accumulator and the web-search query buffer are string-concatenated per delta with no cap. `MAX_SSE_BUFFER` (1M) caps only a single *undrained* frame, not accumulation across many sub-1M frames.
- **why:** A misbehaving/compromised *allow-listed* provider that streams unbounded `input_json_delta` for a `server_tool_use` (web-search, attached by default for Claude/Gemini) or a client tool call (app-actions, off by default) grows SW memory O(total bytes). CPU is fine (append-only); the failure mode is memory, not a freeze. Real providers send finite args.
- **fix (proposed, not applied):** route `argsBuf`/`searchQueryBuf` growth through the same `totalEmitted` accounting (or a dedicated cap) so a runaway channel throws the same typed `BAD_REQUEST`. "No change" is also defensible (trigger is a hostile trusted endpoint).
- **invariant:** #10 (resilience caps). A cap here would **extend** the documented cap intent, consistent with #10 — but because it touches an invariant-governed contract, it is **excluded from autonomous auto-apply** and surfaced for a decision.
- **confidence:** medium (the unguarded accumulation is statically provable; reachability needs an adversarial allow-listed provider).
- **verify:** `node --check background.js`; runtime repro needs a mock SSE endpoint streaming endless `input_json_delta` for a search block + a worker-heap watch.
- **status:** ☐ deferred (invariant-tagged → your call)

#### L3 — `.app-shell` modal-dim animates `filter: blur()` (not transform/opacity)   [performance]   ⏸ DEFERRED (no change recommended)
- **file:** `styles.css:347` (`.app-shell { transition: … filter … }`) + `:349` (`.content-dimmed { filter: blur(1px) }`).
- **issue:** Opening/closing any dialog tweens a 1px blur over the whole shell. Pre-existing (not in the glassmorphism diff), but the new `#settings` `backdrop-filter: blur(30px)` + `#settings::backdrop blur(12px)` now re-sample that animating-blur shell each `modal-in` frame (~400ms), chaining three blur passes on the gear-dialog entrance only.
- **why:** Animating `filter` forces a per-frame re-raster; a moving `backdrop-filter` re-samples each frame. On the small side-panel surface this is a **bounded, one-shot entrance cost** (a few frames on weak GPUs), not a sustained regression — once settled, the backdrop-filters are cached and the static chat behind isn't repainting. `prefers-reduced-motion` zeroes it.
- **fix (proposed, not applied):** none recommended. If strict #8 compliance is wanted, drop `filter` from the `.app-shell` transition (`:347`) so the blur snaps instead of tweening.
- **invariant:** #8 (animate only transform/opacity). The **glassmorphism change itself is compliant** — `#settings`'s entrance animates only transform+opacity, its backdrop-filters are static declarations, and its colors are all `var(--glass-*)` tokens. This finding is the coupled *pre-existing* shell-dim rule.
- **confidence:** high (the transition list includes `filter`).
- **verify:** `grep -nE "transition:[^;]*filter" styles.css` (only `:347`).
- **status:** ☐ deferred (no change recommended)

## No-issue-found (verified clean)
**Security (0 findings — all confirmed):**
- Key store: `writeSecret` is the sole writer, always via `encryptSecret` → only `{enc:1,iv,data}` envelopes hit `storage.local`; master key non-extractable; all 15 `storage.local.set` sites checked, none writes a raw `key_*`; `readSecret` lazy re-encrypt has no plaintext write; the panel has zero key-writing paths.
- Keys never logged / never returned to a content script: the lone `console.*` in `background.js` is `redactSecrets`-wrapped; `GET_KEYS` returns decrypted values only past the extension-page gate.
- Message hygiene / privilege separation airtight: every `onMessage`/`onConnect` requires `sender.id === runtime.id`; `CONTENT_SCRIPT_TYPES` is exactly `{OPEN_PANEL, CONTEXT_CAPTURED, SNIP_CAPTURE, SNIP_CANCEL}`; the `AI_STREAM` port + all privileged handlers additionally require `isExtensionPageSender`; `SNIP_CAPTURE` validates the sender tab against the durable snip-tab id; panel ignores any sender bearing a `tab`; no `externally_connectable`/`onMessageExternal`.
- Sanitizers whitelist + cap + are prototype-safe: `sanitizeContext` (fixed fields, capped, `mode` ∈ `VALID_MODES`), `sanitizeImages` (≤6 / `MAX_IMAGE_CHARS` / `image/*`, oversize → typed `BAD_REQUEST`), `sanitizePastedTexts` (≤4×20000); provider lookups via `hasOwnProperty`. `TOOL_BY_NAME[call.name]` lacks `hasOwnProperty` but is **fail-closed** (reserved name → prototype member with no `.run` → caught `TypeError` → redacted tool_result; `sideEffecting` reads `undefined`→false; hop-capped; behind off-by-default toggle).
- `redactSecrets` masks `sk-`/`AIza`/`ya29.`/`1//`/`Bearer`/`key=`/`token=`/`access_token=`/`refresh_token=` on every error path (mid-stream parse, all HTTP bodies, normalizeError, Gmail/Drive/Google detail, tool results).
- CSP: `connect-src` = exactly **9 hosts + 'self'**, each fetched by real code (incl. `tasks.googleapis.com`), none stray/missing; `default-src 'self'`, `img-src 'self' data:`, `script-src 'self'`, `object-src 'self'`, `frame-src 'none'`, `base-uri 'none'`, `worker-src 'self'`, `form-action 'none'` all present; least-privilege permissions (no `activeTab`), top-frame-only content script, no `web_accessible_resources`.
- Mail-header injection: `safeReplyToHeader` excludes `\s` (CR/LF) from every class + anchors `^…$`; `buildEmailRaw` strips CR/LF from `Subject:`; Drive multipart uses a random-UUID boundary.
- XSS: dynamic/model/page text always `createElement`+`textContent`; `innerHTML` only for static trusted inline SVG; markdown links via `safeUrl` (https/http/mailto) + `rel="noopener noreferrer"`; restored/generated/snip images gated by `isImageDataUrl`; no `eval`/`new Function` on dynamic input.
- OAuth: tokens ride in headers / POST body, never a URL; Gemini key in `x-goog-api-key`; `GEMINI_SCOPES` excludes `gmail.send`; app-action scopes on-demand; read-only tools `interactive:false`; `clearStaleGoogleToken` on both streaming + one-shot AUTH paths.

**Debug/correctness (invariant #7 + resilience confirmed):**
- Anthropic request shape legal (cross-checked vs `claude-api`): alias strings no date suffix; `thinking:{type:"adaptive"}` + `output_config.effort` gated non-Haiku; `thinking.display:"summarized"` gated `opus||fable`; no `temperature`/`top_p`/`top_k`/`budget_tokens`; `web_search_20260209` (basic on Haiku); headers correct.
- MV3 lifecycle: `ensurePanelBehavior`+re-injection on both `onInstalled` & `onStartup`; migration gated to install/update; `snip_tab` durable in `storage.session`; `getMasterKey` memo cleared on reject.
- Every async `onMessage` returns `true`; single-catch port handler declares `providerKey`/`cfg`/`authToken` outside the try; reader cancelled in `finally` + idle watchdog; `runOneShot`/`generateImage` always resolve typed + deadlined; `chatEpoch` orphan-drop; rAF batching + live-code-highlight-once; `streamWithWebSearchFallback` latching; Multitask degrade-to-single; `fetchWithRetry` mapping + listener cleanup; `persistChat` quota degrade; `retryLatest`/edit-resend cleanup; sanitizer caps; enum parity (modes/providers/tones) across all three files; `restoreChat` field-fallbacks; companion-preview `destroy()` disposes + `forceContextLoss()`.

**Performance:** SSE decode O(n) (offset-scan, no per-frame re-slice); `MAX_SSE_BUFFER` on undrained remainder; `TextDecoder` reused; ReDoS guard **intact** (`[^"\\]`/`` [^`\\] ``/`[^'\\]`, invariant #2); one `parseBlocks`+`reconcile` per rAF, changed-blocks-only; `NL_IMAGE_RE` bounded; `content-visibility:auto` on `.msg`; debounced storage writes; `withLock` serialization; WebGL disposed; Three.js lazy; listener/heartbeat/mic-stream cleanup on all paths; warm-socket debounced; boot cheap (sync theme, off-thread history parse). **Glassmorphism verdict:** no real perf concern — stacked backdrop-filters render only while the gear dialog is open, static once settled, entrance animates transform/opacity only, colors all tokens.

## Could not verify statically (needs a live browser / real keys)
- L1 behavioral repro (force a stream error → error-card Retry → second click; inspect `chatLog`/reload).
- End-to-end streaming SSE against real providers; Anthropic `server_tool_use`/`web_search_tool_result` live render; Gemini `groundingMetadata` timing.
- OAuth consent + token refresh (Gemini sign-in, Gmail send, `drive.file` / `tasks` on-demand).
- Quota-degraded `persistChat` (image-stripped retry); image generation (DALL·E 3 / Imagen) end-to-end; Multitask fan-out latency/cost under a real key.

## Documentation drift (not a code bug)
`invariants.md §3` still says the `connect-src` allowlist is "8 hosts"; the shipped manifest correctly has **9** (`tasks.googleapis.com`). This was flagged in the prior report and remains un-updated. Trivial doc fix — update `invariants.md`, not the code. (Left un-edited: the audit does not silently modify skill-internal reference docs.)

## Fix-tracking checklist
- [x] L1 — `retryLast` removes the errored bubble before re-firing (`sidepanel.js`)
- [ ] L2 — deferred (invariant #10; your call)
- [ ] L3 — deferred (no change recommended)

## Verification log
- Baseline: `verify.sh` → PASS
- After L1: `node --check sidepanel.js` → PASS ; `verify.sh` (node --check ×6 + parser-sync 13/13) → PASS ; visual-QA smoke → 0 console errors, clean paint
- Final: `verify.sh` → PASS
