# Invariants — the DO-NOT-BREAK list

Distilled from `CLAUDE.md`, `REVIEW_PROMPT.md`, and the code. **Every one is a hard
constraint.** A proposed fix that would change any of these must be flagged and
escalated (never auto-applied) — say so explicitly instead of quietly breaking it.
Line numbers are hints; **locate by identifier name** (grep) since lines drift.

### 1. Parser copies stay in sync
`parseBlocks` and `parseFenceFile` exist in **both** files and MUST produce identical
block data:
- `sidepanel.js` — `parseBlocks` ≈L4498, `parseFenceFile` ≈L4528 (live streaming render)
- `parser.worker.js` — `parseBlocks` ≈L19, `parseFenceFile` ≈L50 (off-thread history parse)
Any edit to one copy must be applied **identically** to the other in the same step.
`node test/parser-sync.js` (13 fixtures) fails on drift. The test extracts each function
by brace-matching, so **keep braces balanced** — no `{`/`}` inside string/regex literals
in these two functions.

### 2. ReDoS guard in `highlightCode`
`sidepanel.js` `highlightCode` ≈L4805. Its string-literal regex keeps `\\` excluded from
every negated class — `[^"\\]`, `` [^`\\] ``, `[^'\\]`. **Never** simplify these to
`[^"]` etc.: without the backslash exclusion, `\\.` and `[^"]` both match a backslash, so
an unterminated string with a run of backslashes in (untrusted) model output backtracks
catastrophically and freezes the main thread.

### 3. CSP `connect-src` is an exact 8-host allowlist
`manifest.json` ≈L12. Exactly: `api.anthropic.com`, `api.openai.com`,
`generativelanguage.googleapis.com`, `api.deepseek.com`, `www.googleapis.com`,
`oauth2.googleapis.com`, `gmail.googleapis.com`, `api.web3forms.com` (+ `'self'`). Adding
a provider/endpoint means adding its host here **and** keeping `default-src 'self'`,
`img-src 'self' data:`, `script-src 'self'`, `object-src 'self'`, `frame-src 'none'`,
`base-uri 'none'`, `worker-src 'self'`, `form-action 'none'`. Do not widen with wildcards.

### 4. API keys are encrypted envelopes
`key_anthropic`/`key_openai`/`key_gemini`/`key_deepseek` are AES-GCM `{enc:1,iv,data}`
envelopes (`background.js`: `writeSecret` ≈L1729, `readSecret` ≈L1717, `encryptSecret`
≈L1697, `getMasterKey` ≈L1658 — non-extractable IDB key). **Never `storage.local.set` a
raw key.** The panel reads decrypted keys only via `GET_KEYS` and never touches ciphertext.
Keys are never logged or returned in error text — `redactSecrets` (≈L2267) masks them.

### 5. No `innerHTML` for dynamic data (XSS)
All model output and page-derived text is built with `createElement` + `textContent`.
`innerHTML` is allowed **only** for static, trusted inline SVG icon strings (e.g. the FAB
icon in `content.js`, check/chevron SVGs in `sidepanel.js`). Markdown links pass
`safeUrl` (`sidepanel.js` ≈L4791: `https`/`mailto` only) + `rel="noopener noreferrer"`.
Restored image strings pass `isImageDataUrl` before becoming an `<img src>`.

### 6. Message hygiene / privilege separation
`background.js`: every `onMessage`/`onConnect` path requires `sender.id === chrome.runtime.id`;
privileged handlers **and** the `AI_STREAM` port additionally require an extension-page
sender (`isExtensionPageSender` ≈L306). Content scripts may send only the 4
`CONTENT_SCRIPT_TYPES` (≈L309): `OPEN_PANEL`, `CONTEXT_CAPTURED`, `SNIP_CAPTURE`,
`SNIP_CANCEL`. No privileged handler (keys, snippets, one-shots, image gen, OAuth, support,
`WARM`, `GET_LATEST_CONTEXT`) may be reachable from a content-script sender. Provider/field
lookups use `hasOwnProperty` (no prototype-pollution reach).

### 7. Anthropic request shape (defer to `claude-api`)
Exact alias model strings (no date suffixes). Do **not** send
`temperature`/`top_p`/`top_k`/`budget_tokens`. Adaptive thinking + `output_config.effort`;
`thinking.display:"summarized"` only when `model.includes("opus") || model.includes("fable")`
(`buildBody` ≈L1275). Header `anthropic-dangerous-direct-browser-access: true`;
`anthropic-version: 2023-06-01`. `max_tokens` = 16384 for Claude (`ANTHROPIC_MAX_TOKENS`),
8192 otherwise (`MAX_TOKENS`). **Confirm any change here against the `claude-api` skill.**

### 8. Motion & color tokens
`styles.css` defines `--t-fast/base/slow/grand` + `--ease-*` and theme color tokens. Every
duration/curve/color reads from a token — **never hard-code** a `ms`/`s` duration or a hex
color. Animate only `transform`/`opacity`; `prefers-reduced-motion` zeroes durations.

### 9. Mirrored enums across three files
Keep aligned in `content.js`, `background.js`, and `sidepanel.js`:
- **modes**: `github-pr | github-code | logs | ticket | generic` (`detectMode` in content.js ≈L344; `detectModeFromUrl` in background.js ≈L2334; `VALID_MODES` ≈L224; `SUGG_BY_MODE` in sidepanel.js ≈L3393)
- **providers**: `anthropic | openai | gemini | deepseek` (`PROVIDERS` ≈L49; `MODELS` in sidepanel.js ≈L185)
- **tones**: `detailed | minimal | tutor | uiux | security` (`TONE_PROMPTS` ≈L1533; `TONES` in sidepanel.js ≈L246)

### 10. Resilience contracts (don't regress)
Deadlines on every fetch (`HEADERS_TIMEOUT_MS` 30s, `IDLE_STREAM_MS` 60s, `IMAGE_GEN_TIMEOUT`
60s, `ONESHOT_TIMEOUT_MS` 90s); SSE caps `MAX_SSE_BUFFER` 1M / `MAX_STREAM_CHARS` 2M; the
stream reader is cancelled in a `finally`; serialized storage via `withLock` (≈L562); typed
errors `{code,message}` (never red text); `chatEpoch` (`sidepanel.js` ≈L174) drops orphan
async results; content.js is bfcache-safe under one `AbortController`.
