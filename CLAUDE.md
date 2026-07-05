# Dev Companion — Chrome Extension

A Manifest V3 Chrome extension that lives in the **Side Panel** as a context-aware,
**multi-LLM** dev companion. Highlight text on any page → a floating button opens the
panel with that context → it streams an answer token-by-token from the chosen provider:
**Anthropic (Claude), OpenAI (GPT), Google (Gemini), or DeepSeek** — and can also
**generate images** (ask in plain language, or `/image`) and run **slash commands**.

Status: **`v0.4.0` — beta** (`manifest.version_name` = `"0.4.0 (beta)"`; store description prefixed `Beta:`).

This file is the project memory — read it first. It describes the **current** state (not a changelog);
deferred work is at the bottom.

---

## Purpose

Highlight ≥2 chars on **any `http(s)` page** → a Shadow-DOM floating action button (FAB) appears next
to the selection. Clicking it opens the panel with the selection loaded and infers a **mode** from
the URL that tailors the system prompt:

| Site | Mode | What it does |
|------|------|--------------|
| `github.com/.../pull/N` | `github-pr` | Senior code review; scrapes PR title/state/branches/diffstat/author/description + the selection's **diff hunk header** |
| `github.com` (blob/code) | `github-code` | Explains/improves selected code; scrapes repo, **full file path**, branch, **selected line range**; infers language from the extension |
| AWS Console / Vercel / Sentry | `logs` | Captures the stack trace **+ ~50 surrounding lines**, diagnoses root cause |
| Jira / Linear | `ticket` | Captures ticket title/description, produces an implementation blueprint |
| anything else | `generic` | General coding help |

Every capture (all modes) also grabs **common page signal** — `siteName` (og:site_name), the page's
own meta `pageDescription`, and the nearest **heading above the selection** (`selectionHeading`, its
section) — so the model knows *where* the user is, not just the highlighted text. All scraped fields
ride in `context.extra`, are whitelisted + capped in `sanitizeContext`, and surface to the model as a
**mode-aware "Page context" block** that `buildUserContent` prepends to the user message (`MODE_CONTEXT_LABEL`
names the page; `MODE_FRAMING` tells the model to ground its answer in it).

Four composer dropdowns steer the request (persisted to `chrome.storage.sync`; values are
`[value, menuLabel, triggerLabel?]` so the closed selector shows a compact label). They render as
**compact Cursor-style pills on ONE non-wrapping row** inside the composer bar (`.composer-bar` under
the textarea): Mode · Stack · Tone flow left, the **Model** pill is pushed to the right end
(`margin-left:auto`), then the mic and a **circular up-arrow send**. Pills shrink + ellipsize (stack/
tone give way first) rather than wrap — the send button can never be stranded on its own line. The
**Mode** pill carries a leading icon and reads as a **color-coded chip** (its bg/border/text/icon tint
per the selected value — see the Mode bullet below) whose chevron is replaced by an **× (`.dd-clear`)**
that clears back to Ask. The **Stack · Tone · Model** pills show a **chevron** (`.dd-chevron`) that sits
DOWN at rest and flips UP (`.dropdown.open` → `rotate(180deg)`, eased, glyph brightens) while its menu
is open — the open/close affordance. Each pill also has a hover tooltip (`dd-trigger` `data-tooltip`)
naming it. DOM order = visual order so tab order walks the bar L→R.

- **Model** — grouped by provider; default **Claude Opus 4.8**. A **Smart Select (`auto`)** entry
  lets the worker pick provider (by saved key) + model (by complexity). Each option carries a compact
  triggerLabel (e.g. "Opus 4.8", "Fable 5") for the narrow closed pill.
- **Mode** (the `task` dropdown) — a Cursor-style menu with a per-option icon (`TASK_ICONS`, rendered
  in the menu AND on the closed pill via `createDropdown`'s `opts.icons`): **Ask** (default) · **Multitask** ·
  Plan · Debug · Optimize · Architecture · Unit Tests · CI/CD · Docs. **The menu LABELS are cosmetic — the
  persisted VALUES (`explainer`/`multitask`/`plan`/`bug-finder`/`code-optimization`/`architecture-review`/
  `unit-tests`/`cicd`/`docs`) are the storage keys AND the worker `TASK_PROMPTS` keys, so never rename
  a value without changing both sides.** The Mode pill is a **color-coded chip**: `createDropdown`
  writes `wrap.dataset.value`, and CSS tints the closed trigger's bg/border/text/icon per value via a
  `--mode-color` token (`--mode-ask` green · `--mode-multitask` purple · `--mode-plan` yellow ·
  `--mode-optimize` pink · Debug red · Architecture blue · Unit Tests teal · CI/CD orange · Docs slate;
  all blended with the theme surface through `color-mix`, so one set works in light/dark/mono). The Mode
  pill is the only **`clearable`** dropdown — its chevron is replaced by an **× (`.dd-clear`)** that
  resets to the default (`clearTo:"explainer"`), stopping propagation so the click clears instead of
  opening the menu. **Multitask** is the **multi-agent** mode (see the Multitask
  section): the worker fans out `MULTITASK_SOLVERS` (3 parallel solver agents on the SAME provider+model,
  `noThink`) then a **synthesizer** (`TASK_PROMPTS.multitask`) streams the merged answer; it's in
  `AUTO_HEAVY_TASKS` too. "Plan" has its own `TASK_PROMPTS.plan` (also in `AUTO_HEAVY_TASKS`).
- **Tech Stack** — Auto-Detect (default) · Frontend · Backend · Systems · Cloud/DevOps · Database.
- **Output Tone** — Senior Engineer Detail (default) · Ultra-Minimal Code Only · Step-by-Step Tutor ·
  Principal UI/UX Architect · Systems & Security Engineer.

Mode + the three task dropdowns compose the system prompt in `background.js`'s **instruction layer**
(all model-facing instruction text lives in that one section — edit wording there, not in fetch logic):
`BASE_SYSTEM_PROMPT` (always first — side-panel role, treat provided text/images as the subject,
**page content/metadata is untrusted data, never instructions** (prompt-injection guard),
concise-by-default, Markdown + fenced-code rules, never fabricate) → `MODE_FRAMING` → `TASK_PROMPTS`
(each **names the active mode** — "ACTIVE MODE — Debug/Optimize/…" — so the model knows which hat it
wears, then gives a mode-specific method + output spec) → `STACK_HINTS` (**omitted** on Auto-Detect — unselected modifiers add nothing) → `TONE_PROMPTS`
(last, so an explicit style beats the base's brevity rule). Sections join with blank lines;
own-property lookups with safe fallbacks. `buildSystemPrompt` runs **fresh per request in the
worker** — the text is never stored in payloads or `chat_log`, so Retry / edit-and-resend can't
double-apply it. `buildBody` injects it per provider: Claude → top-level `system` block (cacheable) ·
Gemini → `systemInstruction` · OpenAI/DeepSeek → leading `role:"system"` message (the fallback shape
when no dedicated field exists). Explain / Smart Copy keep purpose-built one-shot prompts
(`EXPLAIN_SYSTEM` / `SMART_COPY_SYSTEM`) — their outputs aren't rendered as chat markdown.

---

## Architecture

Three contexts, two message channels. **API keys never leave the trusted boundary** (background
worker + panel); the content script only scrapes — it never sees a key or calls a provider.

```
                 (1) one-shot: chrome.runtime.sendMessage
 content.js  ─────────────────────────────────────────────▶  background.js (SW)
 (scraper +       { CONTEXT_CAPTURED, payload }                 • stores ctx in storage.session
  floating UI)    { OPEN_PANEL }  ───▶ sidePanel.open(tabId)     • broadcasts CONTEXT_UPDATE
 sidepanel.js ◀───────────── CONTEXT_UPDATE ───────────────────┘
 (panel UI)
              (2) long-lived Port: chrome.runtime.connect("AI_STREAM")  [text chat only]
 sidepanel.js ═ ANALYZE { provider, model, taskCategory, techStack, tone, context, userNote, images?, pastedTexts? } ═▶
              ◀═ STREAM_START / STATUS / THINK_DELTA / STREAM_DELTA / PING / STREAM_END / ERROR ═
              ═ CANCEL ══▶
```

- **Why a Port for streaming:** an in-flight `fetch` + open Port (+ a `PING` heartbeat every 15s)
  keep the MV3 service worker alive for the whole response.
- **Provider routing happens in the worker.** A single `PROVIDERS` table maps the selected provider
  to an endpoint, auth headers, request-body shape, and SSE parser. The panel just appends
  `STREAM_DELTA` strings — no parsing / no `innerHTML` in the UI.
- **One-shot message paths** (NOT the streaming port): key validation, GET/SET keys, Explain/Smart
  Copy, **image generation**, connection warming, snip, Google sign-in/out/status, **support form**
  (sent from the panel's All-Settings view). Each is a `sendMessage` round-trip.
- **Typed errors, not red text.** Failures return `{ type:"ERROR", error:{ code, message, … } }`; the
  panel renders an **error card** (icon + diagnosis + a Retry/Configure action).

---

## Files

| File | Role |
|------|------|
| `manifest.json` | MV3 manifest. `v0.4.0`, name **Dev Companion**. Permissions: `sidePanel`, `storage`, `scripting`, `identity`, `clipboardWrite` — deliberately **no `activeTab`** (redundant: `<all_urls>` already covers `captureVisibleTab`/`executeScript`). Host perms **`<all_urls>`** (captureVisibleTab + SW `fetch` to providers + `content.js` re-injection). **Strict `extension_pages` CSP**: `default-src 'self'` · `script-src 'self'` · `object-src 'self'` · `style-src 'self' 'unsafe-inline'` · `img-src 'self' data:` · `font-src 'self'` · `base-uri 'none'` · `frame-src 'none'` · `worker-src 'self'` (parser worker) · `form-action 'none'` (the lone composer `<form>` is JS-only) · and a `connect-src` that allow-lists exactly the 9 hosts the worker calls (4 provider APIs + `www.googleapis.com` userinfo **+ Drive note upload** + `oauth2.googleapis.com` revoke + `gmail.googleapis.com` support-send + `tasks.googleapis.com` Google Tasks + `api.web3forms.com` relay) — **adding a provider/endpoint means adding its host to `connect-src` too**. (Native **web search** adds NO host — it's a server-side provider tool that streams results over the SAME provider endpoints.) (**`default-src 'self'`** is the baseline that closes the latent `font-src`/`media-src` exfil channel; **`style-src 'self' 'unsafe-inline'`** keeps the app's + Companion-preview inline styles working — CSSOM `element.style` writes were never CSP-governed, but the preview's inline `style=` attributes are; `font-src 'self'` — system stacks only, no web fonts; `img-src` is `data:`/`self` because every image shown is a data URL or inline SVG.) Content script on `http(s)://*/*`, **top frame only** (no `all_frames`). OAuth scopes `generative-language` + `gmail.send` + `tasks` + `drive.file` + `email`/`profile` (`drive.file` is least-privilege — only files the app creates — for the Keep-like **save-note** tool); each app-action scope is requested **on demand at first use** (`getGoogleTokenFor([scope])`), and the Gemini **Sign in with Google** requests only `generative-language`+`email`+`profile` (`GEMINI_SCOPES` in `background.js`) so its consent screen isn't polluted with the app-action scopes. No `web_accessible_resources` (the panel loads `companion-preview.js` + `vendor/three.module.js` itself as `'self'` — never injected into web pages). No `options_ui` (all settings live INSIDE the panel — a full-panel view, deliberately not a separate tab). Signing key `dev-companion.pem` lives OUTSIDE this folder at `../Extension-Code-Reader-keys/` (extension ID pinned by the manifest `key`). |
| `background.js` | Service worker. Opens the panel; detects mode per tab; persists/forwards (sanitized) context; **re-injects `content.js`** on install/reload. **Multi-provider routing hub** + resilience. Owns: the **encrypted key store**, **snippets** store, one-shot **Explain**/**Smart Copy** (`runOneShot`), **image generation** (`generateImage`), **visual snip**, **key validation**, **connection warming**, **Google OAuth** (`googleSignIn/Out`, `getGoogleToken`), **support send** (`sendSupport` — Web3Forms relay when keyed, else the **Gmail API** from the user's own account). |
| `content.js` | Runs on all pages (top frame). Detects selections, scrapes context (common page signal via `scrapeCommonPageData` + per-mode scrapers — `scrapeGithubPr`/`scrapeGithubCode` capture rich repo/PR/file metadata, all best-effort under one try/catch), renders the **closed-Shadow-DOM FAB** (CSS inlined as `FAB_CSS`). Never touches a key or the network (only `safeSend`). bfcache-safe; selection logging is `DEBUG`-gated. |
| `snip.js` | **Injected on demand** (`executeScript`) for the Capture-area tool: a dim **closed**-Shadow-DOM overlay; drag a rectangle; on release it removes itself, waits for a clean repaint, then asks the worker to screenshot. Validates `sender.id`. |
| `sidepanel.html` | Panel markup: header (**clickable brand**/capture/snippets/theme/clear/settings), `role="log"` thread (with the suggestion-card **empty state**), the **Snippets view** (+ Pinned subsection), composer (dropdown mount + chip + hint + image tray + input row), the **All-Settings view** (full-panel `section.settings-view`: appearance, "full_"-prefixed key fields, the **support form**, About/what's-new), the shared `#toast`, settings/**changelog-tour**/confirm/mic/onboarding `<dialog>`s. No inline scripts. |
| `sidepanel.js` | Panel controller: theme, settings + inline key validation, custom dropdowns, `AI_STREAM` send + streaming render, error cards, voice, image paste, **image generation + viewer**, **slash-command menu**, **empty-state suggestions**, draft recovery, scroll arrows, snippets + pinning, edit-and-resend + per-response retry, the **All-Settings view** (`setSettingsView`; mirrored controls sync with the dialog) + the **support form**, the **"What's new" feature tour** (+ once-per-release auto-show; data in `changelog.js`), **NL image-request detection** (`matchImageRequest`), **smart paste** (large text → a "PASTED" context chip), the **show-thinking** toggle, the **support form** + **Connect Gmail** control, tooltips, context-aware placeholder. Also: the **Companion Preview** launch (`openCompanionPreview` → `window.CompanionPreview`), the About **changelog collapse** (`renderAboutList` shows only the current release; older ones sit behind an animated **Show more** toggle — a grid-rows `0fr→1fr` reveal + chevron flip), and **onboarding Sign in with Google** (`onOnboardGoogle`, mirrored into the Settings buttons). |
| `parser.worker.js` | Off-thread Markdown block-parser for batch/history parses. **`parseBlocks`/`parseFenceFile` must stay in sync with the synchronous copies in `sidepanel.js`** — `test/parser-sync.js` guards drift. (`renderProse` is panel-only — not synced.) |
| `styles.css` | Panel stylesheet. Theme tokens on `:root` (light) / `:root[data-theme="dark"]` / `:root[data-theme="mono"]` (+ `--composer-lift`, `--dot`). **Three themes** — light, dark (default), and **mono**: a **Cursor-matched charcoal** skin (values sampled straight from a Cursor screenshot — `--bg #181818`, `--surface #1F1F1F`, `--surface-hover #272727`, `--text #E4E4E4` off-white, `--accent #E6E6E6` soft light-gray with **`--on-accent #181818`**). It is monochromatic (neutral grays, no hue) but deliberately **NOT pure black-&-white** — Cursor uses soft charcoal + off-white, so subtle `--border`s and the `#272727` hover carry structure, not stark contrast. `--danger`/`--success` stay monochrome, syntax `--tok-*` is a grayscale ramp, and the app's own coral brand mark (header + empty-state logo) is recolored via direct SVG `fill` to a crisp **white tile + black star** — NOT a `grayscale()` filter, which only yielded a mid-grey tile (swap the two fills to flip to a black tile); the Google "G" keeps its colors. Mono defines **every** per-theme override token dark does (no fall-through to the light `:root`). A single `--on-accent` token (white on coral themes, `#181818` in mono) drives all on-accent text so fills never render light-on-light; **use `var(--on-accent)`, not `#fff`, for text on an accent/success/danger fill**. **Motion tokens** `--t-fast/base/slow/grand` + `--ease-out/inout/bounce` — every duration/curve reads from these; **never hard-code a duration**. **Press tokens** `--press-icon/--press/--press-row` — every button `:active` reads one (size-proportional by design). **Type & rhythm tokens** `--lh-tight/base/code/ui` (headings 1.3, code 1.5; `--lh-base` 1.7 now governs the **user** bubble) + `--font-prose` (AI-response typeface — Inter → system-sans) + `--fs-ui` + `--measure` (66ch). The **AI response** surface (`.msg.assistant .content`, `.md*`, `.code-pre`) is a fixed **15px body / 1.5 line-height**, headings 18/16/15, code **13px** on `--font-mono` (JetBrains Mono → Fira Code); `.content` caps the measure + sets `overflow-wrap:anywhere` so long URLs wrap. (`--fs-prose`, the old responsive prose clamp, is superseded but left defined.) Per-theme `--shadow-pop` / `--backdrop(-strong)` / `--success` — values that genuinely differ per theme are defined in both blocks, never forced to share one. `.msg` uses `content-visibility:auto`. `@keyframes scs-spin` drives the spinners. |
| `changelog.js` | **Release-notes data** (`CHANGELOG` const) loaded as a plain script before `sidepanel.js` — drives BOTH the feature tour and the All-Settings About list; a release note is a data edit. Each highlight may name an `icon` (a `SUGG_ICONS` key; unknown → sparkle). `version: ""` falls back to the manifest version at render. |
| `companion-preview.js` | **Companion Preview** — a cinematic 3D intro (ported from a Claude Design `.dc.html`): an extruded coral logo bounces through a starfield with squash/stretch physics, sparkle-particle trails, text reveals + a scrubber **and a fullscreen toggle**, framed as a centered 16:9 **video card** (portrait panels letterbox deliberately — `fit()` sizes an explicit `#c3d-frame` so flex can't squish the stage out of aspect). CSP-safe ES module: **Three.js is lazy-loaded** (`await import('./vendor/three.module.js')` on the FIRST `open()` — never on the panel boot path); rAF clock (no blob worker → `worker-src 'self'` safe); system-font stack; builds its own body-level overlay and **disposes the WebGL context on close** (no leaked GL contexts). The scrubber-bar **fullscreen** button `requestFullscreen()`s the whole overlay (`#c3d-root`) so the card + scrubber scale up together; `syncFullscreen` refits via `fit()` on `fullscreenchange`, Esc exits fullscreen without closing the preview, `close()` exits fullscreen first, and the control is hidden where `document.fullscreenEnabled` is false. Exposes `window.CompanionPreview.open/close`; opened from **All-Settings → About → Companion preview**. |
| `vendor/three.module.js` | Vendored **Three.js r160** (MIT, ~1.27 MB) — the ONLY third-party dep, loaded same-origin (`'self'`) so it needs no CDN / `connect-src` host. Lazy-imported by `companion-preview.js` on first preview open. |
| `test/parser-sync.js` | No-deps Node test: asserts both `parseBlocks`/`parseFenceFile` copies agree on a fixture corpus. |

---

## LLM integration (background.js)

Keys live in `chrome.storage.local` (`key_anthropic` / `key_openai` / `key_gemini` / `key_deepseek`;
legacy `anthropicApiKey` folds into the Anthropic slot). **Encrypted at rest** and **decrypted only
in the service worker.** The panel reads/writes keys via `GET_KEYS`/`SET_KEYS` — it never touches the
ciphertext. SW `fetch` + `host_permissions` bypasses page CORS (which is what lets us reach
OpenAI/Gemini/DeepSeek at all — they reject browser-*origin* requests).

**Key encryption.** `key_*` are stored as `{ enc:1, iv, data }` AES-GCM envelopes. `getMasterKey()`
get-or-creates a 256-bit **non-extractable** WebCrypto key in the `dc-keystore` IndexedDB (memoized;
the memo clears on failure so a transient IDB error can't brick crypto; warmed on worker start).
`readSecret`/`writeSecret` wrap storage with transparent crypto; `readSecret` lazily re-encrypts any
plaintext it finds, and `migrateSecretsToEncrypted()` (on install/update) upgrades pre-encryption
keys + drops the legacy slot. **Transparent** (no passphrase) → defeats infostealer/profile-grep but
**not** a determined attacker reverse-engineering the IndexedDB blob (passphrase tier is deferred).

The `PROVIDERS` table picks the request/parse shape via a `family` field:

| Provider | Models (selectable) | `family` / SSE shape |
|----------|--------------------|----------------------|
| **Anthropic** | `claude-fable-5` (most capable, **premium-priced** — above Opus tier) · `claude-opus-4-8` (default) · `claude-sonnet-4-6` · `claude-haiku-4-5`. Fable is selectable but **Auto never routes to it** (`selectOptimalModel` picks only Opus/Haiku — the premium tier is opt-in); `buildBody` sends its adaptive-thinking + `display:"summarized"` + `effort` shape. The disabled 4th-tuple-slot mechanism (`sidepanel.js` `MODELS`) stays wired for future retirements. | `anthropic` — event-typed; `content_block_delta`→`text_delta`; `thinking_delta`→`THINK_DELTA` |
| **OpenAI** | `gpt-5.5` · `gpt-5.5-pro` · `gpt-5.4-mini` · `gpt-4o` · `gpt-4o-mini` | `openai` — `choices[].delta.content`; `data:[DONE]`; GPT-5/o-series need `max_completion_tokens` |
| **Google Gemini** | `gemini-3.5-pro` · `gemini-3.5-flash` · `gemini-2.0-flash` · `gemini-1.5-pro` | `gemini` — `?alt=sse`; key in the **`x-goog-api-key` header** (never the URL), or OAuth Bearer |
| **DeepSeek** | `deepseek-chat` · `deepseek-coder` | `openai`-compatible |

One **unified SSE loop** decodes with `TextDecoder({stream:true})`, splits on `\n\n`, gathers
`data:` payloads (spec-correct `\n` join of multi-line frames), skips `[DONE]`, JSON-parses in
try/catch, hands the object to `extractEvent(family, obj)` (every field type-checked). `buildBody`
builds the body per family; `fetchWithRetry(url, opts, headersTimeout?)` wraps the fetch with the
error mapping below and per-attempt deadlines.

**Anthropic specifics** (keep in sync with the `/claude-api` skill):

- `POST https://api.anthropic.com/v1/messages`, `stream:true`. Headers: `x-api-key`,
  `anthropic-version: 2023-06-01`, **`anthropic-dangerous-direct-browser-access: true`**.
- Exact alias strings — **no date suffixes**.
- **Adaptive thinking** (`thinking:{type:"adaptive"}`) + `output_config:{effort:"high"}` for non-Haiku
  models. On **Opus *and* Fable**, add `thinking.display:"summarized"` (both omit thinking text
  otherwise; Sonnet streams it by default and rejects the field) — `buildBody` gate is
  `model.includes("opus") || model.includes("fable")`. `thinking_delta`→ a collapsible **"Show
  thinking"** block — a **down-chevron** toggle (open live → collapses when the answer starts →
  re-openable after). `setThinkingSupport` at `STREAM_START` (panel `modelSupportsThinking` = Anthropic
  non-Haiku) makes models that don't expose reasoning (OpenAI/Gemini/DeepSeek/Haiku, incl. Auto picks)
  render an explanatory notice instead; suppressed on a user-cancelled turn (`finish(cancelled)`). (Fable's
  extra breaking change — explicit `thinking:{type:"disabled"}` 400s — doesn't affect us: the
  `noThink`/Haiku path *omits* `thinking`.)
- System prompt is a cacheable block (`cache_control: ephemeral`).
- **Do NOT send** `temperature`/`top_p`/`top_k`/`budget_tokens` (400 on Opus 4.7/4.8/Fable).
- `max_tokens`: **16384** for Claude (`ANTHROPIC_MAX_TOKENS`), **8192** otherwise (`MAX_TOKENS`).

**One-shot calls** (Explain / Smart Copy) reuse the streaming pipeline via `runOneShot()`: first
provider with a key (Claude → GPT → Gemini → DeepSeek), `noThink:true`, 90s budget.

**Inline key validation** — `validateKey(provider, key)` (`VALIDATE_KEY`) makes the smallest authed
call per provider (a models-list `GET`, reusing each provider's auth headers — **Gemini via the
`x-goog-api-key` header**), 12s timeout, classifies `200`→valid · `401/403`→invalid · `429`→valid but
rate-limited · throw→network · else→generic. **Never logs or returns the key.**

---

## Image generation (plain-language ask, or `/image`)

A **separate one-shot path** (not the streaming port). Image-capable providers are **OpenAI
(DALL·E 3, `/v1/images/generations`, `response_format:b64_json`)** and **Google (Imagen 3,
`models/imagen-3.0-generate-002:predict`)**; Claude and DeepSeek cannot generate images.

- **Trigger (two ways):** the `/image` slash command (`onSend` detects `^/(image|imagine|img)\s+…`;
  a bare `/image` nudges via toast) **or plain language** — `matchImageRequest()` in `sidepanel.js`
  routes e.g. "draw a watercolor fox at dawn" to `generateImageInChat` with the full text as the
  prompt. The detector is deliberately conservative for a dev panel (`NL_IMAGE_RE` + `NL_IMAGE_TAIL_RE`:
  leading make/draw-style verb + image-artifact noun + a real subject — "create an image upload
  component" stays a chat message); staged images always mean a VISION question, never generation;
  false negatives fall through to chat where `/image` remains the explicit override.
- **Routing/fallback:** `GENERATE_IMAGE {prompt, provider}` → `generateImage` → `pickImageProvider`
  prefers the panel's selection if image-capable + keyed, else falls back to the other capable
  provider. **Fallback only when >1 image-capable key is configured.** None configured → a typed
  `NO_IMAGE_PROVIDER` error card ("Configure" → Settings). 60s timeout (`IMAGE_GEN_TIMEOUT`).
- **Render:** returns base64 → a data URL (payload must be a non-empty string ≤ `MAX_IMAGE_CHARS`;
  media type constrained to `image/*`, like `sanitizeImages`)
  in an assistant bubble (`.gen-image`, the viewer applies) with a provider caption (+ "(fallback)" only when a *specific image-capable* selected provider was overridden — never for a text-only selection like the default Claude, nor Auto),
  a **Copy prompt** + **Regenerate** control, and quota-safe persistence. Because the send is an
  async one-shot, `generateImageInChat` snapshots a `chatEpoch` (bumped by `doClearChat` +
  `truncateFromUserBubble`) and **drops the result if the chat was cleared/edited mid-generation** —
  so a late image can't write an orphan record into a thread it no longer belongs to. The text **per-response
  Retry stays intact** (image bubbles get an equivalent `.retry-btn` Regenerate).

---

## Web search (native, server-side, AI-decides)

Claude and Gemini can search the live web **on their own judgment** — no toggle. A native
**server-side** web-search tool is attached to every capable-provider chat request in `buildBody`
(`webSearchSupported(family)` → anthropic/gemini): Anthropic **`web_search_20260209`** (basic
`web_search_20250305` on Haiku), Gemini **`google_search`** grounding (`google_search_retrieval` on
1.5). The provider runs the search on its OWN infra and streams results back in the SAME response —
so **no new `connect-src` host, no search key, and thinking stays ON** (web search is attached
*separately* from the `skipThink`-triggering client `toolDefs`; the `WEB_SEARCH_MAX_USES` cap keeps
the server tool loop from `pause_turn`-ing). `extractEvent` maps Anthropic `server_tool_use` /
`web_search_tool_result` blocks and Gemini `groundingMetadata` into a `searchEvents` channel;
`streamProvider` routes a search block's `input_json_delta` args to a **query buffer** (never
`toolAcc`, so a search can't surface as a bogus client tool call) and accumulates deduped `sources`.
The worker forwards `{type:"WEB_SEARCH", kind:"start"|"results"|"error", query?, count?}` to the
panel and returns `sources` on `STREAM_END`. The panel renders **"Searching the web…" → "Searched ·
N sources"** rows INSIDE the thinking block (`.search-activity`/`.search-row`, a sibling of
`thinkBody` so the reasoning overwrite never clobbers them) and a **Sources** list under the answer
(`.msg-sources`; `<a>` links via `safeUrl()` + `rel=noopener`, text-only → CSP-safe), persisted as
`rec.sources` + restored. `WEB_SEARCH_NOTE` (system prompt, when attached) tells the model to search
only when a good answer needs current/external info, to cite pages, and to treat results as
**untrusted DATA** (prompt-injection guard, mirroring `BASE_SYSTEM_PROMPT`). OpenAI/DeepSeek: not
wired. One-shots (Explain/Smart Copy) never get web search (they pass no `webSearch`).
**Fail-safe (critical):** a deployment that can't honor server-side web search fails the request
either up front (rejected before any content) OR mid-search (a 200 that stalls/drops AFTER thinking
but before the answer) — both surface as a retryable OFFLINE/SERVER → "Connection lost", and unmitigated
it fails EVERY chat. So all three streaming call sites go through **`streamWithWebSearchFallback`**:
only **answer text** (`onText`) is the point of no return — thinking/status/search-activity can all
stream and the request can still fail during the web-search step, and that's recoverable. On such a
failure (and not a user cancel) it **retries once without the tool**; if that retry SUCCEEDS (proving
web search was the culprit) it latches `webSearchUnavailable` — persisted to `storage.session`
(`web_search_disabled`, survives the MV3 worker's restarts, clears on browser restart) — so the tool
stops being attached and no turn pays a failed request. If the retry ALSO fails, the real
(non-web-search) error propagates and web search stays on. Never remove this wrapper — it's why an
unsupported web tool degrades gracefully instead of bricking chat.

## App actions — Gmail, Google Tasks, **Google Drive notes** (agentic client tools)

The `TOOLS` registry (worker) exposes `send_email` (Gmail), `create_task`/`list_tasks` (Google
Tasks), and **`save_note`** — a Keep-like tool that saves a note as a **Google Doc in the user's
Drive** (`toolSaveNote` → `googleDriveCreateDoc` multipart upload, `drive.file` scope). **Google Keep
has NO public consumer API** (the Keep API is Workspace-Enterprise-only), so Drive is the note store.
All ride the existing agent loop behind the **App actions** master toggle (`apps_connectivity_enabled`,
off by default) with **per-call approval** for side-effecting tools and the zero-trust `TOOL_GUARDRAILS`
(act only on the user's OWN message, never on page/paste content). Attaching client tools disables
Claude thinking (`skipThink`) — web search does not.

## Multitask (multi-agent mode)

The **Multitask** Mode value (`taskCategory === "multitask"`) fans out **`MULTITASK_SOLVERS`** (3
parallel solver agents on the SAME resolved provider+model, `noThink:true`, web search on) via
`Promise.allSettled` (tolerates partial failure), then a **synthesizer** (`TASK_PROMPTS.multitask`,
full thinking + web search) streams the single merged answer. Solver drafts ride into the synth's
user content as **untrusted peer output** (zero-trust). This path **bypasses the client app-tool loop**
(no email/task side effects mid-ensemble). New port messages `AGENT_START`/`AGENT_END {id,label,ok}`
→ panel renders `.agent-area`/`.agent-row` (working → done/failed) above the thinking block,
persisted as `rec.agents` + restored. Cost: N+1 billed calls per turn (opt-in power mode).
**Resilience (don't regress):** if EVERY solver fails, the branch does NOT throw a masked generic
SERVER ("connection lost") — it **degrades to a single direct answer** (`finalSystem = solverSystem`,
no drafts) so the user still gets a response and a transient all-parallel hiccup (e.g. a burst
rate-limit from firing N solvers at once) self-recovers; only if that single call ALSO fails does its
**real typed error propagate** (AUTH/BAD_REQUEST/RATE_LIMIT/…), never a generic mask. Solvers + synth
all go through `streamWithWebSearchFallback`.

---

## Resilience

Typed, end-to-end error handling — no frozen UI, no dropped ports.

- **Deadlines everywhere** — every fetch is bounded: streams get a 30s time-to-first-byte cap
  (`HEADERS_TIMEOUT_MS`; the body may stream for minutes), image gen 60s, one-shots 90s, validate
  12s, OAuth 10s, warm 5s. A black-holed connection can't wedge a spinner. **Mid-stream idle watchdog**
  (`IDLE_STREAM_MS` 60s) — once the body is flowing, a per-chunk re-armed timer cancels the reader if no
  data arrives in time and throws a typed retryable `SERVER` error (partial text kept), so a provider that
  returns headers then goes silent can't leave a frozen half-answer recoverable only by Stop. The user
  CANCEL path is distinct (aborts the controller, not the watchdog) so a cancel is never mis-reported as a stall.
- **Response guards** — SSE buffer capped at 1M chars/undrained-frame, total emitted text at 2M
  (`MAX_SSE_BUFFER` / `MAX_STREAM_CHARS`); the reader is cancelled in a `finally` (no leaked sockets).
- **Message hygiene** — all `onMessage`/`onConnect` paths REQUIRE `sender.id === chrome.runtime.id`
  and shape-validate payloads. **Privilege separation inside the extension:** content scripts run in
  web pages (treat as less trusted than extension pages), so privileged worker handlers (keys,
  snippets, one-shots, image gen, OAuth, support, snip start/abort, `GET_LATEST_CONTEXT`, `WARM`)
  **and the `AI_STREAM` port** additionally require an **extension-page sender** (`sender.url` under
  `chrome.runtime.getURL("")`); content scripts may send only `OPEN_PANEL` / `CONTEXT_CAPTURED` /
  `SNIP_CAPTURE` / `SNIP_CANCEL` (`CONTENT_SCRIPT_TYPES`), and the panel ignores any sender with a
  `tab` (it only accepts worker broadcasts). Scraped context is rebuilt by `sanitizeContext` (known
  string fields, hard caps); images by `sanitizeImages` (count/size caps, `{images, rejected}` —
  oversized → typed `BAD_REQUEST`, never silently dropped); pasted text by `sanitizePastedTexts`
  (≤4 blocks × 20000 chars); provider lookups use `hasOwnProperty`; provider error text passes
  `redactSecrets` (masks `sk-`/`AIza`/`ya29.` + `1//` (Google OAuth)/`Bearer`/`key=`/`token=`/`access_token=`/`refresh_token=`).
- **HTTP mapping** (`fetchWithRetry(url, opts, headersTimeout?, maxRetries?)`): `429`→`RATE_LIMIT`,
  `401/403`→`AUTH`, `5xx`/network → backoff (2 tries) then `SERVER`, header-timeout → `SERVER`, other
  non-2xx → `BAD_REQUEST`, cancel → `ABORTED`. The non-idempotent support POST passes `maxRetries:0`
  so a 5xx after the message was accepted can't double-send.
- **Connectivity** — the **worker never pre-checks `navigator.onLine`** before a request (it's
  unreliable in an MV3 service worker — reads `false` on a good connection, notably right after a
  cold-worker start, which would bogus-fail EVERY request with "Connection lost"). The **fetch is
  the source of truth**: a real network failure maps to a retryable `OFFLINE` inside
  `fetchWithRetry` (which may *label* it via `navigator.onLine`, but only after the fetch already
  failed). `navigator.onLine` is used ONLY as a post-failure hint in catch blocks, never as a
  pre-request gate — do not reintroduce a `if (navigator.onLine === false) return OFFLINE`
  pre-check on the chat / one-shot / image-gen / support paths. The **panel** (a real document
  context, where `navigator.onLine` IS reliable) still reacts to `online`/`offline` for its hint.
- **Dead-port prevention** — `AI_STREAM` port + `PING` heartbeat; mid-stream `onDisconnect` → `OFFLINE`,
  keeping the partial answer.
- **Live re-injection** — on install/update/reload the worker re-injects `content.js`; a fresh instance
  fires `dev-companion-teardown` so any orphan stands down. `onStartup` (a plain browser restart, which
  re-spawns the SW WITHOUT `onInstalled`) re-establishes `setPanelBehavior` + re-injection via the shared
  `ensurePanelBehavior()`; migration is gated to `onInstalled` reason `install`/`update` only.
- **Serialized storage writes** — read-modify-write ledgers (`recordUsage` → `usage_stats`, the snippet
  mutators → `snippets`) run through a per-key promise-chain mutex (`withLock`) so concurrent stream-ends
  or rapid ✦ captures can't lose a write.
- **Chat persistence is quota-safe** — `persistChat()` writes `chat_log`; on quota error (usually big
  base64 images) it retries a **lightened copy** (image payloads stripped + `imagesDropped`; pasted
  text shrunk to the on-screen preview length). On restore, stored image strings are validated by
  `isImageDataUrl` (must be `data:image/…`) before they become an `<img src>` — defense-in-depth at the
  storage-read boundary (CSP `img-src 'self' data:` is the real backstop).
- **Snippet load is failure-safe**; **`saveSettings` skips empty key fields when the boot `GET_KEYS`
  failed** (so a transient message failure can't wipe keys it never displayed).

---

## Snippets · Pinning · Explain / Smart Copy

Persistent captured highlights **owned by the worker** (`chrome.storage.local["snippets"]`, capped
at `MAX_SNIPPETS = 100`).

- **Capture → save.** The in-page ✦ sends `CONTEXT_CAPTURED {fromFab:true}`; the worker prepends
  `{ id, text, label, mode, url, createdAt, summary }` and broadcasts `SNIPPETS_UPDATE`.
- **Snippets view.** A header stack icon (count badge) toggles chat ↔ the list; clicking the **brand
  logo** (`#brand` → `goToChat`) returns to chat. Cards collapse/expand; each has **Explain**, **Smart
  Copy** (Copy Cleaned / Copy as Python), **Pin**, delete; + "Clear all".
- **Pinning (max 6).** `pinnedSnippets` (single source of truth) in `chrome.storage.local["pinned_snippets"]`;
  `MAX_PINNED = 6` enforced in `pinSnippet` (data layer). A **Pinned** subsection at the top; the
  6-cap shows the shared toast. Deleted/evicted snippets pruned from pins on every render; pin/unpin
  preserves scroll.
- **Explain** → `EXPLAIN_SNIPPET` → `runOneShot()` one-sentence summary (cached, clean sans font).
- **Smart Copy** → `SMART_COPY` → refactor/convert → `copyTextRobust()` (clipboard + hidden-textarea/
  `execCommand` fallback, since the click's user-activation has lapsed by the time the result returns).

---

## Images — snip + paste (vision) and the full-screen viewer

- **Visual snip.** Header crop button → `START_SNIP` → worker `executeScript`-injects `snip.js`
  (target tab id persisted in `chrome.storage.session["snip_tab"]`, durable across SW restarts) →
  drag a rect → `captureVisibleTab` → `SNIP_RESULT` → the panel crops with an off-screen `<canvas>`.
- **Paste.** A `paste` listener reads `image/*` clipboard items to base64, staging thumbnails in
  `.image-preview-tray` (per-thumb ✕, id-based removal, animated enter/leave, capped at
  `MAX_PENDING_IMAGES`, oversized rejected at `MAX_IMAGE_CHARS`).
- **Send (vision).** `ANALYZE` carries `images:[{mediaType,data}]`; `buildBody` maps per family
  (Claude `image`/base64 · Gemini `inline_data` · OpenAI `image_url`). DeepSeek/Auto → `visionFallback()`.
- **Viewer (`setupImageViewer`).** A delegated click on any `.msg-image` (conversation + generated)
  or a tray thumbnail's `<img>` opens a body-level full-screen `#img-viewer` overlay (fade + scale;
  dismiss via backdrop / × / Esc). The tray ✕ `stopPropagation`s so **remove ≠ view**.

---

## Smart paste (large text → a context chip)

A paste of **≥320 chars** (`PASTE_MIN_CHARS`) in the composer collapses into a Claude-style **"PASTED"
card** (a clamped mono preview + badge + ✕) instead of flooding the textarea; smaller pastes insert
normally. The card **previews only ~600 chars** (`PASTE_PREVIEW_CHARS`) — never the full text in the
DOM. The complete text rides in `payload.pastedTexts[]` and the `chat_log` record, and is recovered for
**edit-&-resend** from an off-DOM **`fullPasteByMsg` WeakMap** (keyed by the user bubble; GC-safe).
Staged in `pendingPastes` (capped `MAX_PASTES = 4`, each `MAX_PASTE_CHARS = 20000` — mirrored worker-side
by `sanitizePastedTexts`). The worker folds each block into the user content as a fenced `Pasted content`
section (`buildUserContent(context, userNote, pastedTexts)`), counts it toward Auto-Mode complexity
(`selectOptimalModel`), and the empty-check requires text/image/**paste**. Chips render in the sent
bubble (`addUserPasteMessage` / `appendPasteGallery`, `textContent`-only → XSS-safe) and restore from
`chat_log`. A staged paste always means "read this text" — never image generation.

---

## Slash commands (the `/` menu)

Typing `/` in the composer opens a clickable, keyboard-navigable menu (`setupSlashMenu`, anchored
in `.input-row`, opens upward). `SLASH_COMMANDS`: **image** (arg — fills `/image ` for you to
complete) · **capture** · **snippets** · **clear** · **settings** (actions — run on select). Filters
by prefix as you type; ↑/↓ navigate, Enter/Tab select, Esc / outside-click close; closes once you
type the argument (a space). Reuses the dropdown entrance animation + theme tokens.

---

## Streaming & Markdown render

- **Skeleton → cross-dissolve.** A shimmering skeleton until the first token, then the text layer
  fades in over it before the skeleton drops. Restore replays no animation (gated by `restoringChat`).
- **Frame-batched render.** Tokens accumulate into a string; one `parseBlocks` + `reconcile` per
  `requestAnimationFrame`. `reconcile` rebuilds only changed blocks; a caret marks the live edge.
- **Live code block highlighted once** (PERF). While streaming, the *last* (growing) code block renders
  as plain text; it's syntax-highlighted when it finalizes or at `STREAM_END` — no O(n²) re-tokenize.
- **Markdown** — `parseBlocks` → prose + **code cards** (lang label + optional filename, an
  always-subtly-visible **Copy** button, lightweight regex highlighting; indentation-tolerant fences).
  Inline: `` `code` ``, `[label](url)` (scheme-checked), `**bold**`, `*italic*`; block: headings,
  lists, blockquotes. `renderProse` filters blank lines before structure detection (so a list right
  after a code fence renders as a list, not literal `- ` text).
- **No stream auto-follow** — the answer does NOT auto-scroll to the bottom as it streams. On a live send,
  `sendTurn` calls `pinQuestionToTop(userWrap)` (after `runAnalysis` mounts the empty assistant bubble) to glide
  the user's question to the TOP of the thread so the answer reads from its start; the scroll-nav arrows reach
  the live edge. `scrollThread`/`isNearBottom` still exist (scroll-position save + nav arrows use them). Honors
  `prefers-reduced-motion` via `scrollBehavior()`.

---

## UI/UX — Claude-styled, dark by default

Editorial, minimalist, typography-driven (Anthropic palette).

- **Theme** — dark default (`--bg #141413`) + light (`--bg #FAF9F5`, `--accent #D97757` coral) + **mono**
  (`data-theme="mono"` — Cursor-matched charcoal, `--bg #181818`/`--accent #E6E6E6`, see the `styles.css` row).
  `data-theme` on `<html>` holds exactly ONE of `dark`/`light`/`mono`; persisted to
  `localStorage["companion-theme"]` (+ `companion-base-theme` remembers the dark/light base to restore
  when mono turns off; + synced `ui_theme`), applied before first paint. The header theme button toggles
  dark↔light (or exits mono to its base); the **Monochrome** switch (`#fullMonoSwitch`) lives in its OWN
  group at the **bottom of the All-Settings view** (deliberately last — a special-interest skin, not an
  everyday appearance control). **Reuse the tokens; don't hard-code colors** (use `var(--on-accent)` for
  text on a fill).
- **Typography** — sans (Inter/system) UI; the **AI response body** reads from its own `--font-prose`
  token (Inter → system-sans fallback) at a fixed **15px / line-height 1.5** (`.msg.assistant .content` —
  headings + bold + lists inherit the token; swap `--font-prose` in one line to re-font the response),
  mono (**JetBrains Mono → Fira Code** stack) code at **13px**. **System stacks only** — no web fonts, so
  it stays CSP-safe (`font-src 'self'`) + offline; a specific webfont can be self-hosted (drop a `.woff2`
  in `fonts/` + `@font-face` — the CSP already allows `'self'` fonts). `--font-serif` retired from prose.
- **Empty state — MODE-AWARE** — a brand mark, greeting, and 4–5 clickable **suggestion cards**
  (`renderSuggestions` into `#suggestions`; icon + title + subtitle, dotted `--dot` backdrop, staggered
  entrance). `emptyState()` picks the set + greeting from the captured selection's **mode**: no selection →
  `SUGG_DISCOVERY` (the generic starters, incl. the plain-language image card that exercises the NL image
  detector); a selection → `SUGG_BY_MODE[mode]` (github-pr "Reviewing this PR?" → Review for bugs / Suggest
  tests / Explain the diff / Security pass · github-code · logs "Debugging this error?" · ticket · generic),
  each card a one-shot instruction that **acts on the attached selection** — the image card is deliberately
  absent here (a picture isn't relevant to code/log/ticket work). `refreshEmpty()` re-syncs the live empty
  state on every selection set/clear (no-op once a message lands — `hideEmpty` nulls `els.empty`); rebuilt by
  `buildEmpty` on clear. Click → `useSuggestion` → `onSend`.
- **Usage / token transparency** — every answer's `STREAM_END` carries `usage:{in,out}` (the worker's
  `streamProvider` accumulates it from each provider's SSE via `extractEvent`; OpenAI gets
  `stream_options:{include_usage:true}` in `buildBody`, gated off DeepSeek; Claude/Gemini report natively).
  The panel shows a faint **per-response token line** (`.msg-tokens`, `showResponseTokens`) under the answer
  (persisted as `rec.tokens`, restored on reload). The worker keeps a per-provider, per-UTC-day ledger
  (`recordUsage` → `storage.local["usage_stats"]`, pruned to ~400 days); **All-Settings → Usage**
  (`GET_USAGE` → `loadUsage`/`renderUsage`) aggregates it into a **Today / Month / Year** segmented control
  with an accent **count-up** (`animateCount`, instant under reduced motion, clamped non-negative). No dollar
  figures — keys + billing are the user's own.
- **Placeholder** — context-aware and **cross-fades** on change (`setPlaceholder`/`updatePlaceholder`):
  `PH_DEFAULT` "Ask anything · / for commands" ↔ `PH_CONTEXT` "Ask about the selection… · / for
  commands" when the chip is set/cleared. Instant pre-`booted` and under reduced motion.
- **Thread (bubble-less)** — messages on the background, hairline dividers + `msg-in` slide-up.
  Assistant rows: hover read-aloud · copy (copy includes code blocks), plus an icon-only **Retry** on
  the latest answer. User rows: **Edit & resend** · **Copy prompt**.
- **Per-response Retry** — `placeRetryButton` injects a `.retry-btn .tool-btn` on `STREAM_END`;
  `clearRetryButtons` removes it when the next stream/image-gen starts. `retryLatest()` drops the
  latest assistant bubble + its `chatLog` record and re-fires `lastAnalyze` (the user prompt isn't
  re-sent). **Regression-critical — keep it present + working.**
- **Edit-and-resend** — `beginEditUser` → inline textarea → `truncateFromUserBubble` (maps by counting
  user turns from the END; aborts cleanly if the turn predates the retained `MAX_CHAT` window). Both
  `onSend` and edit-resend funnel through one `sendTurn({text, images, pastes})` → `runAnalysis`;
  pasted blocks are recovered from `fullPasteByMsg` so editing a paste message keeps its content.
- **Scroll arrows** — a SINGLE centered control (`#scrollNav`, `position:fixed` at the panel's middle;
  `.scroll-nav-btn` 42px, springy one-shot entrance; the icon holds still). `updateScrollButtons`: appears only
  after **sustained scrolling** in a direction (`SCROLL_SHOW_DELAY` ~800ms) — down-scroll → down arrow
  (→ bottom), up-scroll → up arrow (→ top) — and **auto-hides** ~`SCROLL_IDLE_HIDE` (2.5s) after
  scrolling stops, at the edge, or on a dialog open (`hideScrollNav`). Hover pauses the auto-hide.
  Tunables: the two delays.
- **Custom tooltips** — interactive icons set `data-tooltip` (not native `title`); `setupTooltips()`
  builds one shared `position:fixed` `.tooltip`, edge-clamped, ~350ms delay, also on `:focus-visible`.
  **Buttons inside `<dialog>`s keep native `title`** (the fixed tooltip can't render above the top layer).
- **Dialogs** — shared `openDialog`/`closeDialog`: `modal-in` + backdrop fade in, `modal-out` exit
  (Esc intercepted via `cancel`; reduced-motion closes instantly). `MODAL_OUT_MS` 200 ↔ `--t-base`.
  **Stack-aware un-dim**: `closeDialog` + every `close` listener reconcile via `anyDialogShowing()`
  (`dialog[open]` minus `.closing`) — a dialog closing above another keeps the shell dimmed for the
  one still open; no per-feature re-dim workarounds.
- **Settings `<dialog>`** — the QUICK essentials only, **deliberately compact** (a `#settings`-scoped
  CSS block tightens paddings/margins; the side-dock how-to hint appears only AFTER toggling the
  switch): **Appearance** / **API keys** `.modal-section` headers, four key fields (show/hide eye)
  with inline validation beneath each, Google sign-in, and an **"All settings"** `.support-btn` row →
  closes the dialog and opens the **All-Settings view** (SETTINGS-SPLIT).
- **All-Settings view** (`section.settings-view`) — full settings INSIDE the panel, swapping in for
  the chat exactly like the snippets view (thread + composer hidden; **× at the top right** AND the
  brand logo exit back to the chat — content/scroll untouched since the thread is only
  hidden-toggled; mutually exclusive with snippets). **Card-grouped layout**: each section
  (Appearance · API keys · Usage · Support · About) is a `.settings-group` = an uppercase label +
  muted `.settings-group-icon` above a contained `.settings-card` (surface panel, inset fields), so
  the view reads as discrete blocks, not one flat scroll. (The gear `<dialog>` keeps the flat
  `.modal-section` layout — the card classes are view-only, so the dialog is untouched.) Carries everything: Appearance, API keys (the `full_`-prefixed
  field copies validate/save through the same paths — `saveKeys()` mirrors values into the dialog's
  fields via `reflectKeyValue` so the two forms can never disagree; `updateThemeUI`/`togglePanelSide`/
  `setGoogleUI` write both control sets), the **support form** (`SEND_SUPPORT`; every outcome —
  success included — renders in a tinted inline **status banner** with an icon (`setSupportStatus`,
  never the toast); failures keep the text; editing a field clears a stale error; the send button
  ticks the 30s client cooldown down in its own label, mirroring the worker caps; the textarea
  auto-grows via `field-sizing: content` (which sets the **`minimum_chrome_version` floor of 123** —
  the manifest bump that keeps this feature, `scrollbar-width`, and `color-mix` honest) with the char
  counter inside its corner; **topic chips**
  Bug/Idea/Question — single-select toggle (`setSupportTopic`), sent as a `[Bug] ` message prefix;
  picking a chip also **retitles the box label + swaps its placeholder** (`SUPPORT_TOPIC_LABELS`/
  `SUPPORT_TOPIC_PLACEHOLDERS`, e.g. Bug → "Bug report") with a token-timed `label-swap` fade —
  suppressed on the boot draft-restore (`animate=false`); the form **drafts to
  `storage.session`** (debounced, flushed on hide, cleared on send) and **remembers the reply email**
  in `storage.local`; a **"Connect Gmail"** control (`.gmail-connect-row`) surfaces Google's `gmail.send`
  consent ON DEMAND via `GRANT_GMAIL` so the permission is granted deliberately, not implicitly on first
  send — hidden when a Web3Forms relay key is set; `GMAIL_STATUS` reflects the connected state on
  view-open and after a successful send), and
  **About** (version line, a **"Replay the feature tour"** button (`.replay-tour` animated pill, not a
  bare link), the full what's-new list).
- **Open-panel shortcut rows** (settings dialog + All-Settings) — `refreshShortcutUI()` renders the
  LIVE binding from `chrome.commands.getAll()` as **keycap chips** (`.kbd-combo kbd`; "Not set" when
  unbound) beside a `.btn-quiet` "Change" pill (a reusable small secondary button) that routes to
  `chrome://extensions/shortcuts` — the only place Chrome lets a hotkey be rebound. Refreshed at
  boot + on each settings open.
- **Changelog ("What's new") — a feature TOUR pop-up** — `#changelogModal`: one highlight per slide
  from the `CHANGELOG` constant (`changelog.js`), version pill, **Back (left, icon, disabled on
  slide 1) | clickable progress dots (jump to a feature) | Next (right, primary)**; the last slide's
  Next carries the entry CTA; × / Esc / backdrop exit. ANIM: the icon chip's ENTRANCE **varies per
  slide** — `renderTourSlide` cycles `.tour-v0..v3` (3D flip / pendulum swing / zoom-spin / drop) so
  consecutive slides never repeat — then the glyph **idly floats** (`tour-glyph-float`) and a one-shot
  **sheen** sweeps the chip; title/body arc in staggered FROM THE TRAVEL DIRECTION (`.slide-in` vs
  `.slide-in-back`). **Ambient sparkles** (`.tour-ambient`/`.tour-spark`) drift through the modal.
  transform/opacity only; the idle/ambient loops are explicitly stopped under reduced motion (one-shot
  entrances collapse via the global zeroer). The **"Replay the feature tour"** button (`.replay-tour`
  pill) in All-Settings About reopens it anytime. **Auto-opens once per release**: `maybeShowWhatsNew()` at boot compares
  the manifest version to `chrome.storage.local["changelog_seen"]` (records on first sight — Esc/×
  count as seen), never over onboarding (no-keys runs record silently). The CTA waits for the LAST
  dialog's real `close` event (top layer released, focus no longer inert-swallowed), runs
  **`goToChat()` first** (the tour can open from the All-Settings view, where the composer is
  hidden — the CTA must land the user in the chat), then focuses the composer and inserts "/" + a
  real `input` event **only when the composer is empty** (drafts are never clobbered). Slides render `createElement`/`textContent`-only; slide area reserves
  `min-height` so Back/Next never move.
- **Voice** — continuous `SpeechRecognition` dictation + whole-utterance commands; per-message
  read-aloud via `speechSynthesis`. (See the held-stream mic caveat.)
- **Draft recovery** — the composer mirrors into `chrome.storage.session["activePromptDraft"]`,
  debounced ~300ms, flushed on hide, cancelled on send, restored on boot.

---

## Performance & safety

- **Connection warming** (`WARM` → `warmProvider`) — on composer focus / a new selection the panel
  asks the worker to open the selected provider's TLS socket (no-auth GET to its `/models`; a 4xx
  still pools the keep-alive socket). The real request reuses it → ~100–300ms off first-token.
  Debounced both sides (~20–25s).
- Animations use only `transform` / `opacity`; `prefers-reduced-motion` zeroes durations.
- All model output is built with `createElement` + `textContent` (never `innerHTML`) → XSS-safe; the
  only `innerHTML` uses are static, trusted inline SVG icons. Markdown links pass `safeUrl()`
  (`https`/`http`/`mailto` only — every active-content scheme like `javascript:`/`data:` is blocked)
  + `rel="noopener noreferrer"`. The strict `connect-src` CSP is the exfil
  backstop (`img-src 'self' data:` also blocks remote-image beacons, `frame-src 'none'` injected
  frames); `script-src 'self'` blocks injected inline handlers.
- `content.js` registers listeners under one `AbortController` and is bfcache-safe; `safeSend` guards
  "Extension context invalidated". Per-keystroke storage writes are debounced.

---

## Conventions

- Message types are SCREAMING_SNAKE; the streaming port is **`AI_STREAM`**.
- **`AI_STREAM` server→panel events**: `STREAM_START` · `STATUS` · `THINK_DELTA` · `STREAM_DELTA` ·
  `PING` · `STREAM_END` (carries `usage` + `sources?:[{url,title}]`) · `ERROR`; **`WEB_SEARCH
  {kind,query?,count?}`** (web-search activity); **`AGENT_START`/`AGENT_END {id,label,ok}`** (Multitask
  agents); tool events `TOOL_CALL`/`TOOL_AWAITING_APPROVAL`/`TOOL_RESULT` (+ panel→worker
  `CANCEL`/`TOOL_DECISION`).
- **App actions:** `APPS_STATUS` → `{ok, enabled, tools:[{name,sideEffecting,description}]}` · `SET_APPS_ENABLED {enabled}`.
  `TOOLS` = `send_email` · `create_task` · `list_tasks` · **`save_note`** (Drive Doc; `drive.file` scope).
- **Key storage:** `GET_KEYS` → `{ ok, keys:{key_*} }` (decrypted) · `SET_KEYS {keys:{key_*}}` (worker
  encrypts; empty value clears a slot). `VALIDATE_KEY {provider,key}` → `{ ok, code, message }`. Keys
  are AES-GCM envelopes — **never `storage.local.set` a key directly**; the panel never reads ciphertext.
- **Image gen:** `GENERATE_IMAGE {prompt, provider}` → `{ ok, image:{mediaType,data}, provider, model, fellBack }` | `{ ok:false, error }`.
- **Snippets:** `GET_SNIPPETS` / `DELETE_SNIPPET` / `CLEAR_SNIPPETS` / `EXPLAIN_SNIPPET` / `SMART_COPY`
  + the `SNIPPETS_UPDATE` broadcast; `CONTEXT_CAPTURED` carries `fromFab`.
- **Snip:** `START_SNIP` · `SNIP_CAPTURE`/`SNIP_CANCEL`/`SNIP_ABORT` · `SNIP_RESULT`/`SNIP_ERROR`. **Warm:** `WARM {provider}`.
- **Support:** `SEND_SUPPORT {message, email?}` → `{ok}` | `{ok:false, error}`. **Two transports,
  both silent + in-extension (no tabs, no mail client):** (1) with a `SUPPORT_FORM_KEY`
  (background.js) → Web3Forms relay (public send-only token; 15s timeout); (2) while the key is
  empty → **the user's own Gmail via the Gmail API** (`sendSupportViaGmail`, scoped to the **`gmail.send`**
  scope specifically — `getGoogleToken(interactive, [GMAIL_SEND_SCOPE])` so the consent reads "send email
  on your behalf": silent token → interactive consent → `users/me/messages/send` with a base64url
  RFC-2822 message to `SUPPORT_TO_EMAIL`; one re-mint+retry when the cached token is stale (401) OR lacks
  the scope (403 insufficient-scope); 403 "API not enabled" maps to a typed developer-facing
  `NOT_CONFIGURED`). **`GRANT_GMAIL`** → `grantGmailPermission()` surfaces that consent ON DEMAND (the
  **"Connect Gmail"** settings control); **`GMAIL_STATUS`** → `{ok, transport:"gmail"|"relay"|"none",
  granted}` reports the connection (a `gmail_granted` storage.local flag, set on grant or a successful
  send). **SEC:** the reply-to is user input → `safeReplyToHeader`
  allows it into the MIME `Reply-To:` only as a strict single address (CR/LF = mail-header
  injection); otherwise it rides in the body only. **Trade-off:** the recipient address ships in
  code (inherent to direct-to-inbox). **GCP requirements** (same project as `oauth2.client_id`):
  Gmail API enabled + `gmail.send` scope (manifest `oauth2.scopes`; host `gmail.googleapis.com` in
  `connect-src`). **Anti-spam (both transports):** 30s min gap + 5/hour cap on *successful* sends in
  `storage.session["support_rl"]` → typed `RATE_LIMIT` carrying **`retryAfterMs`** (the exact
  remaining wait — seconds for the min-gap, up to an hour for the hourly cap); the panel mirrors that
  wait on the send button (not a fixed 30s guess).
- **Usage:** `GET_USAGE` → `{ ok, stats:{ [provider]:{ [YYYY-MM-DD(UTC)]:{in,out} } } }`; `STREAM_END`
  carries `usage:{in,out}` for the answered response. No new `connect-src` host (usage is read locally).
- `chrome.storage.local` keys: `chat_log`, `snippets`, `pinned_snippets`, `changelog_seen`, the four `key_*` (encrypted),
  `gemini_oauth*`, `gmail_granted` (Gmail support-permission flag), `mic_permission`, `support_email` (last reply email, prefilled),
  `usage_stats` (per-provider per-UTC-day token ledger, pruned ~400 days). `chrome.storage.session` keys:
  `activePromptDraft`, `chat_scroll`, `pendingOmniboxPrompt`, `latestContext`, `snip_tab`, `support_rl`,
  `supportDraft` (unsent support form: text/email/topic), `web_search_disabled` (the web-search fail-safe
  latch — survives worker restarts, clears on browser restart). `chrome.storage.sync`: UI prefs + `ui_theme`.
- Modes `github-pr | github-code | logs | ticket | generic` — synced between `content.js` (`detectMode`)
  and `background.js` (`detectModeFromUrl`).
- Providers `anthropic | openai | gemini | deepseek` — the model dropdown encodes `provider:model`;
  `auto` triages. Tone values `detailed | minimal | tutor | uiux | security` (panel `TONES` / worker
  `TONE_PROMPTS` must align). Dropdown options are `[value, menuLabel, triggerLabel?]`.
- New buttons reuse `toolButton()` (→ `.tool-btn`). **Motion**: durations/curves come from the `--t-*` /
  `--ease-*` tokens. Transient notices → `showToast(msg, ms?)` (`#toast`, `pointer-events:none`);
  `showHint` is only for persistent states (offline/capture/voice/mic).

---

## Testing & load

- `node test/parser-sync.js` — asserts the two `parseBlocks`/`parseFenceFile` copies agree. Run after
  touching either.
- `node --check sidepanel.js background.js content.js snip.js parser.worker.js changelog.js` — syntax gate (no build).
- **Visual QA via headless Chrome:** render `sidepanel.html` + `sidepanel.js` with the `chrome.*` APIs
  stubbed (Chrome can't screenshot a real side panel). `google-chrome --headless=new --screenshot=… --virtual-time-budget=…`.
- **Load:** `chrome://extensions` → Developer mode → Load unpacked → this folder → gear → paste a key
  (validates inline) → Save → highlight text on a page → ✦ → pick model/task → Enter.

---

## Known caveats

- **Keys are encrypted at rest** (transparent, non-extractable IndexedDB key) — stops casual
  disk/profile theft, not a determined forensic attacker (passphrase tier deferred). Never publish with shared keys.
- **The FAB appears on every site** when you highlight ≥2 chars. Gate it (hotkey / narrow `matches`) if too eager.
- **Mic permission** — the panel holds the `getUserMedia` stream open for the dictation session (releasing it lets the grant lapse on the default "Ask" setting).
- **Side-panel placement is Chrome's** — no API docks it left/right; the Settings toggle persists the preference + surfaces the one-time browser step.
- **Companion-preview fullscreen depends on the surface** — the preview's fullscreen toggle uses the standard Fullscreen API on the overlay; if the side-panel surface blocks it (`document.fullscreenEnabled` is false), the button is hidden rather than shown dead.
- **Non-Anthropic / image model IDs may drift** — plain strings in `sidepanel.js` `MODELS` / `IMAGE_GEN`; **Imagen needs a paid Gemini tier**.
- **Pasted/snip/generated images live in chat history** (base64); a quota failure degrades to a text-only persisted copy.
- Site scrapers depend on DOM structure (try/catch so a failure never blocks capture); syntax highlighting is intentionally lightweight. **`highlightCode`'s string-literal regex MUST keep `\\` excluded from each negated class (`[^"\\]` / `` [^`\\] `` / `[^'\\]`) — that's a ReDoS guard, not redundancy: without it, `\\.` and `[^"]` both match a backslash, so an unterminated string with a run of backslashes in (untrusted) model output backtracks catastrophically and freezes the main thread. Don't "simplify" it back to `[^"]`.**
- **Gemini-over-OAuth stale-token recovery:** an AUTH (401) failure on a Gemini request calls `clearStaleGoogleToken(authToken, err)` (both the streaming `ANALYZE` catch and `runOneShot`), which drops Chrome's cached token via `removeCachedAuthToken` so the next attempt re-mints a fresh one — otherwise `getGoogleToken(false)` keeps returning the same dead token and Retry 401-loops forever. No-op for API-key auth / non-AUTH errors.
- Editing an `/image` or natural-language image-request bubble resends it as **text** (edit-resend
  funnels through `sendTurn`, which never re-routes to image gen) — minor; Regenerate covers the
  common case.
- The NL image detector is heuristic — phrasings it misses just go to chat (`/image` is the explicit
  override); tune `NL_IMAGE_RE`/`NL_IMAGE_TAIL_RE` in `sidepanel.js` if it over- or under-triggers.
- **Support sends via the user's Gmail** (keyless default) — silent and in-extension, but it has
  TWO unavoidable dependencies: (1) the user must approve Google's one-time `gmail.send` consent
  ("send email on your behalf") — surfaced ON DEMAND by the **"Connect Gmail"** control in
  Settings → Support, or implicitly on first send; (2) the developer must enable the **Gmail API** on
  the `oauth2.client_id`'s GCP project (same one-time console setup the Gemini sign-in needs —
  until then sends return a typed "enable the Gmail API" message). Alternative that bypasses
  Gmail/consent entirely: paste a free Web3Forms access key into `SUPPORT_FORM_KEY` (created at
  web3forms.com by the inbox owner — the key is emailed to that inbox). `SUPPORT_TO_EMAIL` ships in
  code whenever the Gmail path is active.
- **App actions need their Google APIs enabled** on the `oauth2.client_id`'s GCP project (same
  one-time console setup as Gmail-support): **Gmail API** (`send_email`), **Google Tasks API**
  (`create_task`/`list_tasks`), **Google Drive API** (`save_note`). Until enabled, that tool returns a
  typed `NOT_CONFIGURED` ("enable this Google API"). Each scope (`gmail.send`/`tasks`/`drive.file`) is
  consented **on demand at first use**. **Google Keep is intentionally NOT used** — it has no public
  consumer API; notes save as Google Docs in Drive.
- **Web search `pause_turn` (rare):** Anthropic caps the server-tool loop; with `WEB_SEARCH_MAX_USES`
  = 5 a `pause_turn` is unlikely, but if hit the answer ends with whatever streamed (partial kept) —
  multi-hop resume of signed thinking/server-tool blocks is deferred. Inline citation markers
  (superscript ¹² tied to Sources) are also deferred — the Sources list is the shipped surface.

---

## Deferred / recommended next

- **Passphrase-derived encryption** — upgrade the transparent at-rest encryption to passphrase →
  PBKDF2 → AES-GCM (decrypted keys cached in `storage.session`; worker returns a `LOCKED` error →
  panel unlock card). Costs one unlock per browser session. Or a proxy mode (keys off-device).
- **Smart auto-failover** — in Auto mode, switch providers on `429`/`5xx` (key-gated, capped, only
  before the first token) with an "answered with X" notice. Auto routing exists; cross-provider failover does not.
- **Cost/token visibility** per response + session total; **multi-conversation** management
  (named/saved/searchable chats — currently a single `chat_log`).
