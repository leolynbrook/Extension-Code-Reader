# Dev Companion — security-fix Audit Report
_Generated: 2026-07-01 · Mode: autonomous · Scope: whole extension minus `vendor/`_

## Preflight
- Version control: NOT a git repo → backup at `/home/leo/Extension-Code-Reader.bak-20260701-191228` (consider `git init` for real rollback)
- Baseline `verify.sh`: **PASS** (node --check ×6 + parser-sync 13 fixtures)
- CLAUDE.md invariants loaded: yes (`references/invariants.md` used as the DO-NOT-BREAK checklist by all three audit agents)
- Anthropic request shape: confirmed against the **claude-api skill** (not from memory) — see "No-issue-found" below

## Summary
| Severity | Found | Fixed | Deferred | Rejected (invariant) |
|----------|-------|-------|----------|----------------------|
| Critical | 0     | —     | —        | —                    |
| High     | 1     | 1     | 0        | 0                    |
| Medium   | 0     | —     | —        | —                    |
| Low      | 3     | 0     | 3        | 0                    |

Three parallel read-only audits (debug/correctness, performance, security) each worked their full checklist. No Critical finding in any lens. One statically provable correctness gap qualified for autonomous fix; the three Lows are doc-drift/hygiene items where "no change" (or a docs edit) is the recommended resolution.

## Findings

### HIGH

#### H1 — `CLEAR_SNIPPETS` writes the snippet list outside the `withLock` mutex   [debug]
- **file:** `background.js:408–414` (helper `saveSnippets` :573; lock `withLock` :562; sibling mutators `addSnippet` :584, `deleteSnippet` :604, `setSnippetSummary` :616)
- **issue:** Every other snippet mutator serializes its read-modify-write through `withLock(SNIPPETS_KEY, …)`. The `CLEAR_SNIPPETS` handler calls `saveSnippets([])` directly, with no lock.
- **why:** A blind `[]` write can interleave with an in-flight locked `addSnippet` between its `await getSnippets()` and `await saveSnippets(n)` points: a ✦ capture reads the pre-clear list, Clear-all writes `[]`, the capture writes `[newSnip, …oldList]` back — resurrecting cleared snippets and losing the clear. The finding agent rated impact Low (unlikely interleaving, convenience data, self-healing); the severity rubric classifies an unserialized ledger write as **High** ("a lost storage write"), and the fix is the established one-line pattern, so it was ranked High and auto-applied.
- **fix:** Wrap the write in the same lock: `withLock(SNIPPETS_KEY, () => saveSnippets([]))` before broadcasting/responding (channel still kept open with `return true`).
- **invariant:** none — the fix *applies* the pattern that invariant #10 ("serialized storage via `withLock`") requires; no invariant is changed.
- **confidence:** high (statically provable: grep shows `saveSnippets([])` is the only snippet write outside `withLock`)
- **verify:** `node --check background.js` + full `verify.sh`
- **status:** ☑ fixed

### MEDIUM
_None._

### LOW

#### L1 — `safeUrl` admits `http:` links, not just `https:`/`mailto:` as documented   [security]
- **file:** `sidepanel.js:4791–4794` (regex `/^(https?:|mailto:)/i`)
- **issue:** CLAUDE.md and invariant #5 say markdown links pass `safeUrl` → "https/mailto only"; the regex also allows `http:`.
- **why:** No exploitable impact — every active-content scheme (`javascript:`, `data:`, `vbscript:`) is still blocked, anchors carry `rel="noopener noreferrer"`, and a link click is a top-level navigation CSP never governs. Only effect: a plaintext-HTTP navigation, plus a docs/code contract mismatch.
- **fix:** no change to code — reconcile wording (either tighten to `/^(https:|mailto:)/i`, which would also reject legitimate intranet/localhost `http` links, or update CLAUDE.md/invariants to say "https/http/mailto"). UX judgment call for the owner, not a security fix.
- **invariant:** #5 — leaving as-is keeps the load-bearing guarantees intact; tightening would satisfy it more strictly, not break it.
- **confidence:** high · **verify:** manual
- **status:** ☐ deferred (docs decision)

#### L2 — Worker broadcasts `MODE_UPDATE` that no receiver consumes   [debug]
- **file:** `background.js:210` (emit in `updateModeForTab`); panel `onMessage` handles only `CONTEXT_UPDATE`/`SNIPPETS_UPDATE`/`SNIP_*` (`sidepanel.js:650–667`)
- **issue:** `MODE_UPDATE` is fired on active-tab/URL change but nothing listens for it; CLAUDE.md's architecture diagram says the panel receives it — code↔doc drift.
- **why:** No functional failure — the mode that drives the system prompt rides in `context.mode`. Observable gap: mode-aware empty-state suggestions don't refresh on a plain tab switch without a selection; plus one wasted broadcast per tab switch.
- **fix:** no change — intent is ambiguous (latent feature vs vestigial emit). Owner should either wire a panel `MODE_UPDATE` handler that refreshes the empty state, or drop the emit and fix the diagram. Not changed speculatively.
- **invariant:** none (mode enum strings themselves are consistent across all three files)
- **confidence:** high · **verify:** `grep -rn "MODE_UPDATE" *.js` (single hit)
- **status:** ☐ deferred (owner decision)

#### L3 — Hard-coded animation durations/delays in `styles.css` rules   [performance/hygiene]
- **file:** `styles.css:259, 370–374, 487, 619, 626, 843, 1203, 1633`; `companion-preview.js:584`
- **issue:** Spinner-loop periods (`scs-spin 0.7s`/`0.6s`, `pulse 1s`, `shimmer 1.4s`, `mic-pulse 1.2s`) and the suggestion stagger delays (30–230ms) are literals rather than `--t-*` tokens. All `transition:` rules correctly use tokens.
- **why:** Token-hygiene deviation from invariant #8 only. No performance impact — all are `transform`/`opacity` keyframes and `prefers-reduced-motion` zeroes them (`styles.css:1996`).
- **fix:** no change — the `--t-*` tokens model *transition* durations; indefinite spinner periods and incremental stagger offsets are a category they don't cover, and forcing them through tokens would change the motion. `companion-preview.js` is deliberately outside the panel token system per CLAUDE.md.
- **invariant:** #8 — the load-bearing parts (transform/opacity only, reduced-motion zeroing) are intact.
- **confidence:** high · **verify:** `grep -nE "[0-9]+m?s\b" styles.css`
- **status:** ☐ deferred (accepted as-is; optionally document the carve-out in CLAUDE.md)

## No-issue-found (verified clean)

**Security lens**
- Key store: `writeSecret` is the sole key writer (always AES-GCM `{enc:1,iv,data}` envelopes); no plaintext `storage.local.set({key_*})` anywhere; master key non-extractable; `GET_KEYS` returns decrypted values only to extension-page senders; no `console.*` prints a key; `migrateSecretsToEncrypted` idempotent + drops legacy slot.
- Message-validation matrix (full table in the security agent's report): blanket `sender.id === chrome.runtime.id` gate on every path; `CONTENT_SCRIPT_TYPES` is exactly the documented 4; every privileged handler **and** the `AI_STREAM` port require an extension-page sender; every payload shape-validated; panel ignores tab-bearing senders.
- Sanitizers: `sanitizeContext` (whitelist + caps + `VALID_MODES`), `sanitizeImages` (count 6 / size / `image/*` / `{images,rejected}`), `sanitizePastedTexts` (≤4×20000); all table lookups via `Object.prototype.hasOwnProperty.call` — no prototype-pollution reach.
- XSS/DOM sinks: every `innerHTML` assigns static trusted SVG/template markup; model output is `createElement`+`textContent` only; `isImageDataUrl` gates restored images; no `eval`/`new Function` on dynamic input.
- CSP & permissions: `connect-src` is exactly the 8 hosts the worker calls (no dead allowances, no unlisted fetches); all hardening directives present; least-privilege permissions (no `activeTab`); content script top-frame only.
- Mail-header injection: `safeReplyToHeader` rejects CR/LF, only a strict single address reaches `Reply-To:`. OAuth: revoke token in POST body, tokens in `Authorization` headers, never a URL; `GEMINI_SCOPES` excludes `gmail.send`; `clearStaleGoogleToken` on both Gemini AUTH paths.
- `redactSecrets` covers every provider-error path, including the mid-stream frame-parse error.
- Prompt-injection posture: untrusted-data clause first in `BASE_SYSTEM_PROMPT`; page-context block labeled as data in `buildUserContent`.

**Debug lens**
- MV3 lifecycle: `ensurePanelBehavior()` on both `onInstalled` and `onStartup`; migration gated to install/update; teardown event on re-injection; no module-scope state expected to survive suspension (`snip_tab` in `storage.session`); `getMasterKey()` memo cleared on rejection.
- Every async `onMessage` branch that responds returns `true`; the `AI_STREAM` handler resolves provider/model/key/authToken inside one try/catch; `streamProvider` cancels the reader + clears the watchdog in `finally`; `runOneShot`/`generateImage` always resolve typed results.
- `chatEpoch` snapshot/compare present and correct; `doClearChat` + `truncateFromUserBubble` bump it; single `sendTurn` → `runAnalysis` path for send and edit-resend.
- Listener/timer hygiene: content.js under one `AbortController` (bfcache-safe); `cleanupPort` idempotent; `fetchWithRetry` removes the abort-relay listener before each retry; snip overlay teardown idempotent; companion-preview `destroy()` cancels rAF, removes listeners, disposes GL + `forceContextLoss()`.
- Enum parity: modes, providers, tones (+ tasks, stacks) aligned across `content.js`/`background.js`/`sidepanel.js`.
- DOM null-safety: all referenced ids exist in `sidepanel.html`; restore path degrades gracefully; support POST correctly non-retried (`maxRetries:0`).

**Performance lens**
- SSE loop: O(n) offset-scan drain (no per-frame re-slice); `MAX_SSE_BUFFER` checked on the undrained remainder; `MAX_STREAM_CHARS` enforced; one reused `TextDecoder({stream:true})` + final flush.
- Render: one `parseBlocks`+`reconcile` per rAF; live code block plain until finalize (no O(n²) re-highlight); `updateBlockNode` early-returns incl. the plain↔highlighted transition; `renderProse` regexes linear.
- ReDoS: `highlightCode` guard intact (`\\` excluded from every negated string class); `NL_IMAGE_RE` bounded; `redactSecrets`/`parseFenceFile`/`safeUrl` linear.
- Layout/motion: transform/opacity-only transitions via tokens; `.msg` has `content-visibility:auto` + `contain-intrinsic-size`; `nearestHunkHeader` walk is layout-free (`textContent`).
- Storage batching: draft mirror debounced/flushed/cancelled; `recordUsage` + snippet mutators under `withLock` (modulo H1, now fixed).
- Memory/WebGL: preview disposes on every close; Three.js lazy-imported off the boot path; `fullPasteByMsg` WeakMap; image/paste/chat caps present. Theme applied before first paint; history parses off-thread.

**Anthropic request shape (invariant #7)** — confirmed against the claude-api skill: the four alias ids are valid (no date suffixes); adaptive thinking + `output_config.effort` is correct for Opus/Sonnet/Fable and correctly withheld from Haiku (effort errors on Haiku 4.5); `thinking.display:"summarized"` gate (`opus||fable`) matches current display defaults; Fable's `thinking:{type:"disabled"}`-400 is avoided because the `noThink`/Haiku path omits the field; forbidden params absent; `max_tokens` 16384 under every model's output cap; headers (`x-api-key`, `anthropic-version: 2023-06-01`, `anthropic-dangerous-direct-browser-access: true`) correct.

## Could not verify statically (needs a live browser / headless harness)
- Streaming SSE round-trip against each real provider (incl. idle-watchdog and cancel paths).
- OAuth consent + token refresh (Gemini sign-in, `GRANT_GMAIL`, stale-token re-mint on 401).
- Quota-degraded `persistChat` (image-stripped retry on quota error).
- Image generation (DALL·E 3 / Imagen 3) end-to-end, incl. fallback + `chatEpoch` orphan-drop under real latency.
- Web3Forms / Gmail support send + rate-limit (`retryAfterMs`) behavior.
- Companion-preview fullscreen behavior across side-panel surfaces.

## Fix-tracking checklist
- [x] H1 — wrap `CLEAR_SNIPPETS` write in `withLock(SNIPPETS_KEY, …)`
- [ ] L1 — docs decision: `safeUrl` http wording (code change optional)
- [ ] L2 — owner decision: wire or drop `MODE_UPDATE`
- [ ] L3 — accepted as-is (optionally document the animation-literal carve-out)

## Verification log
- Baseline: `verify.sh` → PASS
- After H1: `node --check background.js` → PASS ; `node test/parser-sync.js` → PASS (13 fixtures)
- Final: `verify.sh` → PASS
