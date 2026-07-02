# PERFORMANCE checklist (Agent 2)

Audit hot paths, algorithmic complexity, ReDoS, layout/memory. Read `CLAUDE.md` +
`invariants.md` first. **Flag a perf finding only with a concrete mechanism** — the input that
triggers it and the complexity class. Prefer no change over a speculative micro-opt. Cite
`file:line`. Focus: `sidepanel.js`, `background.js`, `styles.css`, `companion-preview.js`,
`content.js`.

## 1. SSE decode loop (`background.js` `streamProvider` ≈L1115)
- Frames are drained by **offset scan + single slice** (O(n)), not re-sliced per frame (O(n²)).
  Confirm the buffer isn't `buffer = buffer.slice(...)` inside the per-frame loop.
- `MAX_SSE_BUFFER` (1M) is checked against the **undrained remainder after** draining complete
  frames (not before) — a legitimate multi-frame read must not spuriously abort.
- `MAX_STREAM_CHARS` (2M) caps total emitted text+thinking.
- `TextDecoder({stream:true})` is reused across chunks (not re-created per chunk); final flush
  handles a dangling multibyte sequence.
- The reader is cancelled in `finally` (no leaked socket). The idle watchdog (`IDLE_STREAM_MS`
  60s) re-arms per chunk and is cleared on end.

## 2. Streaming render (`sidepanel.js`)
- One `parseBlocks` + `reconcile` (≈L4584) per `requestAnimationFrame`, not per token. Confirm
  the rAF flush is guarded so tokens accumulate into a string and only one parse runs per frame
  (look for the `renderRaf`/scheduled-flush guard near `runAnalysis` ≈L3003 and `parseBlocksAsync`
  ≈L4567).
- **Live code block is plain text while streaming, highlighted once on finalize / `STREAM_END`**
  — no O(n²) re-tokenize of a growing block. Confirm `highlightCode` (≈L4805) is not called on
  the last (growing) block every frame.
- `reconcile` rebuilds only **changed** blocks (keyed diff); `updateBlockNode` early-returns when
  nothing relevant changed, **including** the plain↔highlighted transition. Flag a full-thread
  rebuild per frame.
- `renderProse` (≈L4682) inline-formatting regexes run per block per frame — confirm they're
  linear and not applied to already-rendered nodes.

## 3. ReDoS / catastrophic backtracking (over untrusted text)
Model output and scraped page text are untrusted. Audit every regex applied to them for nested
quantifiers / overlapping alternations:
```
grep -nE "highlightCode|NL_IMAGE_RE|NL_IMAGE_TAIL_RE" sidepanel.js
grep -nE "new RegExp|/.*[+*].*[+*].*/|\[\^" sidepanel.js background.js content.js
```
- `highlightCode` string-literal classes **must** exclude `\\` (`[^"\\]` etc.) — INVARIANT #2,
  confirm intact, never propose simplifying it.
- `matchImageRequest` `NL_IMAGE_RE`/`NL_IMAGE_TAIL_RE` (≈L2684/2689) run on composer input —
  confirm bounded (no `(a+)+`-style nesting).
- `parseFenceFile` (≈L4528) fence regex, `redactSecrets` (bg ≈L2267) masks, and `safeUrl`
  (≈L4791) — confirm linear.

## 4. Layout thrash & motion
- Animate only `transform`/`opacity`; `prefers-reduced-motion` zeroes durations; durations come
  from `--t-*` tokens (INVARIANT #8). Grep `styles.css` for hard-coded times:
  `grep -nE "[0-9]+m?s\b" styles.css` → each hit should be a token *definition*, not a literal
  in a rule.
- `.msg` uses `content-visibility:auto` (skips off-screen paint). Confirm it's present.
- No read-after-write layout thrash in the render loop (reading `offsetTop`/`getBoundingClientRect`
  interleaved with style writes). `nearestHunkHeader` (`content.js` ≈L493) walks up to ~400 rows
  using `textContent` (layout-free) and only `innerText` on the final candidate — confirm no
  `innerText` inside the walk (forces reflow per row).
- `pinQuestionToTop` (≈L3646) and scroll-nav don't force sync layout in a loop.

## 5. Storage write batching
- Draft mirror to `storage.session` is debounced (~300ms), flushed on hide, cancelled on send.
- `recordUsage` (bg ≈L1251) and snippet mutators serialize through `withLock` (≈L562) — this is
  both a correctness (no lost write) and perf (no redundant full-rewrite storms) property.
- Per-keystroke handlers don't write storage synchronously every key.

## 6. Memory & WebGL
- `companion-preview.js`: on close, `dispose()` the scene/geometry/material **and**
  `forceContextLoss()` the renderer — no leaked GL context across open/close cycles. Confirm the
  disposal path runs on every close (incl. Esc / fullscreen exit).
- Three.js is `await import('./vendor/three.module.js')` **only on first preview open** — never on
  the panel boot path. Confirm no static top-level import pulls the 1.27 MB module into boot.
- `fullPasteByMsg` WeakMap keeps full paste text off the DOM and GC-safe; confirm large pasted
  text isn't also held in a growing array.
- Image data URLs are capped (`MAX_IMAGE_CHARS` 12M) and `MAX_CHAT` (200) bounds stored turns.

## 7. First-paint / boot cost
- Theme is applied from `localStorage` **before first paint** (no flash).
- No synchronous heavy work on boot (no full-history highlight at once — history uses the
  off-thread `parser.worker.js`).

## 8. What to explicitly clear (report as clean if true)
O(n) SSE draining · one-parse-per-frame render · live-block-plain-until-finalize · ReDoS guard
intact · transform/opacity-only motion · content-visibility present · WebGL disposed · Three.js
lazy off boot · withLock serialization.
