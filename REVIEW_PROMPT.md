# Code review & hardening pass — Dev Companion extension

## Context

This is a Manifest V3 Chrome side-panel extension (multi-LLM dev companion). Read `CLAUDE.md` first — it is the project memory and describes the current architecture, files, and invariants. **Treat its documented invariants as constraints, not suggestions.**

A live in-browser test pass was just completed. It exercised only the **content-script surface** (FAB injection, selection handling, mode detection, and context capture) on three site modes — generic (`example.com`), `github-code` (a blob page), and `github-pr` (a real PR). Results: the FAB rendered correctly via its closed-shadow-DOM host (`div#dev-companion-fab-host`), capture fired on every page, and there were **zero console errors**, including on GitHub's heavy React-rendered DOMs.

That test could **not** reach the side panel or the service worker — Chrome can't screenshot the panel pane and blocks opening `chrome-extension://…/sidepanel.html` as a tab. So the entire panel + worker codebase is **unverified**: streaming, the SSE parsers, `buildBody`, key encryption, OAuth, image gen, support send, sanitizers, and all panel UI. Your job is to review and harden that untested surface. **No bugs are known going in — do not invent or "fix" non-issues. Report findings honestly, including "no issue found" where that's the case.**

## Step 1 — Run the existing checks

- `node test/parser-sync.js` — must pass (guards drift between the two `parseBlocks`/`parseFenceFile` copies).
- `node --check sidepanel.js background.js content.js snip.js parser.worker.js changelog.js` — syntax gate.

If either fails, fix the cause and document it.

## Step 2 — Audit the security-sensitive paths

For each, confirm the implementation actually does what `CLAUDE.md` claims, and flag any gap:

- **Key store** — AES-GCM envelope (`{enc:1,iv,data}`), non-extractable master key in IndexedDB, `readSecret`/`writeSecret`, the lazy plaintext re-encryption, and `migrateSecretsToEncrypted()`. Confirm keys are never logged, never returned to the content script, and never written to `storage.local` in plaintext.
- **Message hygiene / privilege separation** — every `onMessage`/`onConnect` path requires `sender.id === chrome.runtime.id`; privileged handlers and the `AI_STREAM` port additionally require an extension-page sender; content scripts can send only the `CONTENT_SCRIPT_TYPES` set. Verify there is no privileged handler reachable from a content-script sender.
- **Input sanitizers** — `sanitizeContext` (known fields + hard caps), `sanitizeImages` (count/size caps, typed `BAD_REQUEST` on oversize), and provider lookups via `hasOwnProperty`. Check for prototype-pollution or unbounded-input gaps.
- **Secret redaction** — `redactSecrets` masks `sk-`/`AIza`/`Bearer`/`key=`/`token=` in all provider error text before it reaches the panel/logs. Confirm no error path bypasses it.
- **CSP** — `connect-src` must allow-list exactly the 8 hosts the worker calls and no more; confirm there's no `default-src` and that `img-src` stays `'self' data:`. Flag any endpoint the code calls that isn't allow-listed.
- **Mail-header injection** — `safeReplyToHeader` must reject CR/LF and only allow a single strict address into the `Reply-To:` MIME header.
- **ReDoS guard** — `highlightCode`'s string-literal regex must keep `\\` excluded from each negated class (`[^"\\]` / `` [^`\\] `` / `[^'\\]`). Confirm it hasn't been simplified back to a catastrophic-backtracking form.
- **XSS** — confirm all model output is built with `createElement`/`textContent` (never `innerHTML` except the static trusted inline SVGs) and that markdown links pass `safeUrl()` (https/mailto only).

## Step 3 — Sanity-check the multi-provider path

- `buildBody` per family (anthropic / openai / gemini / deepseek): system-prompt placement, the Anthropic adaptive-thinking + `thinking.display:"summarized"` gate (`opus`/`fable` only), the forbidden params (`temperature`/`top_p`/`top_k`/`budget_tokens`), and `max_tokens` values.
- The unified SSE loop + `extractEvent`: multi-line `data:` frame joining, `[DONE]` handling, the `MAX_SSE_BUFFER`/`MAX_STREAM_CHARS` caps, and reader cancellation in `finally`.
- `fetchWithRetry` error mapping (`429`→RATE_LIMIT, `401/403`→AUTH, `5xx`/network→backoff→SERVER, header-timeout→SERVER, cancel→ABORTED) and the Gemini stale-OAuth-token recovery (`clearStaleGoogleToken`).

## Constraints

- Make the **smallest change that fixes a real, demonstrated problem.** Prefer no change over a speculative one.
- Do not break any invariant documented in `CLAUDE.md`. If a fix requires changing one, call it out explicitly and explain why.
- Re-run Step 1 after any edit.
- Produce a short written report: for each item above — **OK / issue found (with file:line, severity, and the fix applied)**. List anything you couldn't verify statically and would need a runtime/headless harness to confirm.
