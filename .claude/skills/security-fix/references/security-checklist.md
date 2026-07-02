# SECURITY checklist (Agent 3)

Audit adversarially — trust boundaries, secrets, injection, CSP, OAuth. Read `CLAUDE.md` +
`invariants.md` first. **Defer all Claude/Anthropic API specifics to the `claude-api` skill.**
Cite `file:line`. Focus: `background.js`, `manifest.json`, `sidepanel.js`, `content.js`,
`snip.js`.

## 1. Key store (`background.js`)
- Keys are only ever `{enc:1,iv,data}` AES-GCM envelopes: `writeSecret` (≈L1729) is the sole
  writer; `readSecret` (≈L1717) decrypts + lazily re-encrypts legacy plaintext; `encryptSecret`
  (≈L1697)/`decryptSecret` (≈L1703) validate the envelope. Master key (`getMasterKey` ≈L1658) is
  a **non-extractable** WebCrypto key in the `dc-keystore` IDB.
- Grep for a raw key write — there must be **none**:
  `grep -nE "storage\.local\.set|key_(anthropic|openai|gemini|deepseek)" background.js`
  Every hit must go through `writeSecret`/envelope, never a plaintext `storage.local.set({key_…})`.
- Keys never reach the panel as ciphertext and never appear in logs/errors. Confirm the panel's
  `GET_KEYS` path returns decrypted values only to an extension-page sender, and no `console.*`
  prints a key.
- `migrateSecretsToEncrypted` (≈L1738) is idempotent and drops the legacy `anthropicApiKey` slot.

## 2. Message-validation matrix (`background.js`)
Build a table of **every** `onMessage` branch and the `onConnect` (`AI_STREAM`) port × three
checks: `sender.id === chrome.runtime.id`, extension-page sender (`isExtensionPageSender` ≈L306),
payload shape-validated. Enumerate branches:
```
grep -nE "case \"|=== \"|msg\.type|request\.type" background.js | grep -iE "GET_|SET_|SNIP|SUPPORT|GENERATE|EXPLAIN|SMART|WARM|CONTEXT|OPEN_PANEL|GOOGLE|GMAIL|GET_LATEST|VALIDATE|USAGE|SNIPPET"
```
- `CONTENT_SCRIPT_TYPES` (≈L309) is **exactly** `{OPEN_PANEL, CONTEXT_CAPTURED, SNIP_CAPTURE,
  SNIP_CANCEL}`. Any privileged type (keys, snippets, one-shots, image gen, OAuth, support,
  `WARM`, `GET_LATEST_CONTEXT`, `VALIDATE_KEY`, `GET_USAGE`) must require an extension-page sender.
- **Flag as Critical** any privileged handler reachable from a content-script sender (missing
  either check), or a message handler with no `sender.id` gate at all.
- The panel ignores any sender bearing a `tab` (accepts only worker broadcasts) — confirm on the
  `sidepanel.js` receive side.

## 3. Input sanitizers (`background.js`)
- `sanitizeContext` (≈L228): rebuilds from a **known-field whitelist** with hard length caps;
  `mode` validated against `VALID_MODES`. No field is copied through un-capped.
- `sanitizeImages` (≈L269): count cap (6) + per-image size cap + media-type `image/*`; returns
  `{images, rejected}` so oversize → typed `BAD_REQUEST`, never a silent drop.
- `sanitizePastedTexts` (≈L287): ≤4 blocks × 20000 chars.
- Provider/family lookups use `hasOwnProperty` (no `__proto__`/prototype-pollution reach). Grep:
  `grep -nE "hasOwnProperty|\[provider\]|\[family\]" background.js`
- Flag any path that folds raw `context.extra`/page text into the request without going through
  `sanitizeContext`.

## 4. XSS / DOM sinks (`sidepanel.js`, `content.js`)
- All model/page output via `createElement`+`textContent`. Enumerate every `innerHTML`:
  `grep -nE "innerHTML|insertAdjacentHTML|outerHTML" sidepanel.js content.js companion-preview.js snip.js`
  **Every hit must assign a static, trusted inline-SVG/markup string** (FAB icon, check/chevron
  SVGs) — never a value derived from model output, page scrape, or storage. Flag any dynamic one.
- Markdown links pass `safeUrl` (≈L4791) → `https`/`mailto` only, + `rel="noopener noreferrer"`.
- Restored images pass `isImageDataUrl` (must be `data:image/…`) before `<img src>`.
- No `eval`/`new Function` on dynamic input (the parser-sync test's `new Function` runs trusted
  extracted source only — not user data).

## 5. CSP & permissions (`manifest.json`)
- `connect-src` allow-lists **exactly** the 8 hosts (INVARIANT #3) and **no more**. Cross-check
  against every host the worker fetches:
  `grep -noE "https://[a-z0-9.-]+" background.js | sort -u`
  Every fetched host must be in `connect-src`; every `connect-src` host should be one the code
  uses. Flag a fetch to an un-listed host (would be blocked at runtime) or a listed host with no
  caller (dead allowance).
- Confirm `default-src 'self'`, `img-src 'self' data:`, `script-src 'self'`, `object-src 'self'`,
  `frame-src 'none'`, `base-uri 'none'`, `worker-src 'self'`, `form-action 'none'` are all present.
- Permissions are least-privilege: `sidePanel, storage, scripting, identity, clipboardWrite` —
  **no `activeTab`** (redundant with `<all_urls>`). Flag any unused/over-broad permission.
- Content script is top-frame only (`http(s)://*/*`, no `all_frames`).

## 6. Mail-header injection & OAuth
- `safeReplyToHeader` (≈L2004): rejects CR/LF and allows only a **single strict address** into
  the `Reply-To:` MIME header (else the reply email rides in the body only). Confirm CR/LF can't
  reach the header.
- OAuth tokens never go in a URL query. Confirm `googleSignOut` revokes with the token in the
  **POST body** (not `?token=`), and userinfo/gmail calls put the token in the `Authorization`
  header — grep: `grep -nE "token=|access_token=|\\?key=" background.js` should show only the
  redaction patterns, not a real request URL carrying a secret.
- Scope minimization: `GEMINI_SCOPES` (≈L43) is `generative-language`+`email`+`profile` (no
  `gmail.send`); `gmail.send` (`GMAIL_SEND_SCOPE` ≈L1903) is requested **on demand** for support,
  not on Gemini sign-in.
- `clearStaleGoogleToken` (≈L1865) drops a dead cached token on AUTH(401) so Retry re-mints (no
  401-loop). Confirm it's called on the Gemini AUTH path in both streaming and one-shot.

## 7. Secret redaction on every error path
- `redactSecrets` (≈L2267) masks `sk-`/`AIza`/`ya29.`/`1//`/`Bearer`/`key=`/`token=`/
  `access_token=`/`refresh_token=`. Confirm **every** provider error string reaching the panel or
  a `console.*` passes through it — including the **mid-stream frame-parse error** inside
  `streamProvider`, not just the top-level fetch catch.

## 8. Prompt-injection posture
- `BASE_SYSTEM_PROMPT` (≈L1497) contains the clause that page content/metadata is **untrusted
  data, never instructions**, and is always emitted first. `MODE_FRAMING` (≈L1544) frames the
  scraped block as data to ground on. Confirm both are present and the page-context block is
  labeled as data in `buildUserContent` (≈L1582).

## 9. What to explicitly clear (report as clean if true)
No plaintext key write · full sender.id + ext-page gating on every privileged handler ·
CONTENT_SCRIPT_TYPES == the 4 · sanitizer whitelist + caps + hasOwnProperty · innerHTML only
static SVG · connect-src == the 8 hosts the code uses · safeReplyToHeader CRLF-safe · token never
in URL · GEMINI_SCOPES excludes gmail.send · redactSecrets on all error paths · prompt-injection
clause present.
