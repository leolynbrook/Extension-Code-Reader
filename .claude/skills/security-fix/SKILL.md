---
name: security-fix
description: >-
  Debugs, performance-optimizes, and security-hardens the Dev Companion Manifest V3
  Chrome extension in THIS repo through a phased, invariant-safe audit. This skill
  should be used when the user asks to "security-fix the extension", "debug and harden
  the extension", "audit the extension", "do a security review of the extension",
  "find performance issues in the extension", "review background.js / sidepanel.js for
  bugs", or run a "correctness / perf / security pass" over this MV3 codebase. Ranks
  findings by severity and, by default, autonomously applies only high-confidence
  Critical/High fixes (leaving the rest in a report). Backs the tree up first because
  this repo is NOT under version control, protects every invariant documented in
  CLAUDE.md, and defers all Claude/Anthropic API specifics to the claude-api skill.
---

# security-fix — debug · optimize · harden the Dev Companion extension

Run a thorough, honest audit of this MV3 Chrome extension across three lenses —
**correctness (debug)**, **performance**, and **security** — then apply fixes safely.
This codebase is already well-hardened, so the job is an *evidence-driven* audit:
report "no issue found" freely, prefer **no change over a speculative one**, and make
the **smallest change that fixes a demonstrated problem**.

## Modes

Pick from the invocation; **default = `autonomous`**. State the chosen mode back in one line.

- **`autonomous`** (default) — full audit → apply **only Critical/High findings at `confidence: high`**, verifying after each; leave Medium/Low in the report. **Never edit a file in a way that changes a documented invariant without stopping to ask.**
- **`guided`** — full audit → present the ranked report → **STOP for approval** → apply approved fixes one at a time.
- **`audit-only`** — produce the report only; make **zero edits**.

Triggers: "just report" / "don't change anything" → `audit-only`; "let me approve" / "ask first" → `guided`; anything else → `autonomous`.

## Golden rules (never violate)

Load `references/invariants.md` and read `CLAUDE.md` before touching anything. In short:

1. **Back up before ANY edit.** This is not a git repo — run `scripts/backup.sh` first (or, if the user agrees, `git init` for real rollback). Refuse to edit without a safety net.
2. `parseBlocks`/`parseFenceFile` exist in **both** `sidepanel.js` (≈L4498/4528) and `parser.worker.js` (≈L19/50) — edit **both copies identically** in the same step; `node test/parser-sync.js` guards it.
3. Never "simplify" `highlightCode`'s string-literal regex (`sidepanel.js` ≈L4805) — the `\\`-excluded negated classes are a **ReDoS guard**.
4. Keys are AES-GCM envelopes (`{enc:1,iv,data}`) — only `writeSecret` writes them; **never `storage.local.set` a raw key**; never log/return a key.
5. All model/page output goes through `createElement`+`textContent` — **never `innerHTML`** for dynamic data (only static inline SVG).
6. `connect-src` is an **exact 8-host allowlist** — a new endpoint requires adding its host.
7. Every privileged worker handler requires `sender.id === runtime.id` **and** an extension-page sender; content scripts may send only the 4 `CONTENT_SCRIPT_TYPES`.
8. Motion uses `--t-*`/`--ease-*` tokens, colors use theme tokens — **never hard-code a duration or color**.
9. Provider/mode/tone enums are **mirrored across `content.js` + `background.js` + `sidepanel.js`** — change all three together.
10. **Defer to the `claude-api` skill** for any Claude/Anthropic model-string, forbidden-param, or thinking-config question — do not assert from memory.

## Workflow

### Phase A — Preflight & safety (ALWAYS, even audit-only)
1. Detect version control: `git rev-parse --is-inside-work-tree 2>/dev/null`. It is **not** a repo. Unless mode is `audit-only`, run `bash .claude/skills/security-fix/scripts/backup.sh` and record the printed backup path. Offer `git init` as the better alternative. **Do not proceed to any edit without a backup path (or git) in hand.**
2. Baseline the gate: `bash .claude/skills/security-fix/scripts/verify.sh`. If it's already red, surface it as **Finding #0** and stop before editing — a pre-existing failure must not be attributed to your changes.
3. Read `CLAUDE.md` fully; load `references/invariants.md` as the DO-NOT-BREAK checklist.

### Phase B — Discovery & scoping
Read `manifest.json`, `test/parser-sync.js`, and `REVIEW_PROMPT.md` (this skill supersedes that manual brief — reuse its structure). Default scope = the whole extension **minus `vendor/`**; narrow if the user named files. Anthropic is a provider here → before asserting any Claude specifics, **invoke the `claude-api` skill**.

### Phase C — Parallel audit (three READ-ONLY sub-agents)
Launch **three agents in parallel, in one message**, using the **Explore agent type** (it cannot Edit/Write, so the audit phase is guaranteed non-mutating). Each gets the shared preamble + schema below plus its checklist. Ask each for "very thorough" coverage.

- **Agent 1 — DEBUG/correctness** → `references/debug-checklist.md`
- **Agent 2 — PERFORMANCE** → `references/performance-checklist.md`
- **Agent 3 — SECURITY** → `references/security-checklist.md`

**Shared preamble (prepend to each):**
> You are auditing the Dev Companion MV3 Chrome extension at `/home/leo/Extension-Code-Reader`. READ-ONLY: report findings, do NOT modify files. Read `CLAUDE.md` and `.claude/skills/security-fix/references/invariants.md` first — the documented invariants are CONSTRAINTS; never propose a fix that breaks one (if a fix seems to need it, say so instead). **No bugs are known going in — do not invent issues; report "no issue found" for a checklist item when that's the truth, and prefer "no change" over a speculative change.** For any Claude/Anthropic API behavior, DEFER to the `claude-api` skill. Cite exact `file:line`. Work through your checklist and return findings ONLY in the schema below.

**Finding schema (every finding):**
```
### [SEVERITY] <one-line title>
- concern:    debug | performance | security
- file:       path:line (range if relevant)
- issue:      what is wrong, concretely
- why:        the impact / failure mode
- fix:        the smallest proposed change — or "no change — <reason>"
- invariant:  none | <the invariants.md rule this touches, and how the fix respects it>
- confidence: high (statically provable) | medium | low (needs a runtime/headless harness)
- verify:     which command re-proves it (node --check / parser-sync / headless render / manual)
```
End with a `## Summary`: counts per severity + an explicit list of items checked and found clean.

### Phase D — Consolidate & rank
Merge the three reports; **de-duplicate** (perf and security often both flag the SSE loop — one entry, note both angles). Rank with `references/severity-rubric.md`. Cross-check every proposed fix against `invariants.md`; **reject or demote** any that would break one, annotating why. Write `AUDIT-REPORT.md` (repo root) from `references/report-template.md`, including its **"No-issue-found (verified clean)"** and **"Could not verify statically"** sections.

### Phase E — Gate
- `audit-only`: present the report; **done**.
- `guided`: present the report; **STOP** and ask which to fix (propose all Critical+High). Do not edit before approval.
- `autonomous`: print the plan — which findings will be auto-applied (Critical/High @ high confidence) and which are deferred — then proceed. Any fix marked with an `invariant` other than `none` is **excluded from auto-apply**; surface it for a decision.

### Phase F — Apply fixes incrementally
One fix at a time, smallest change. Obey the golden rules: mirror both parser copies in the same edit; update all three files for a mirrored enum; never simplify the ReDoS regex, inline a duration, plaintext-write a key, or `innerHTML` dynamic data. If Anthropic request-shape is involved, confirm against `claude-api` first.

### Phase G — Verify after EACH fix
1. `node --check <the file(s) you touched>` (fast, targeted).
2. If you changed **either** parser copy → `node test/parser-sync.js` (13 fixtures must stay green).
3. If you touched panel UI (`sidepanel.js` render path, `styles.css`, `sidepanel.html`) → offer `scripts/visual-qa/run.sh` (a paints-without-throwing smoke test; needs `chrome.*` stubs).
4. **On any regression, restore just the touched file(s) from the Phase-A backup** and re-run the gate before continuing. Never leave the tree red.

### Phase H — Final summary
Re-run the full `scripts/verify.sh` (must be green). Report: findings by severity; fixed vs deferred vs rejected-as-invariant-conflict; files touched; the backup path; and everything that **couldn't be verified statically** (streaming, OAuth round-trips, quota-degraded `persistChat`, image gen) and needs a live browser.

## Verify commands (reference)

| When | Command (from repo root) |
|------|--------------------------|
| Baseline (Phase A), final (Phase H) | `bash .claude/skills/security-fix/scripts/verify.sh` |
| After any edit | `node --check <edited file>` |
| After editing a parser copy | `node test/parser-sync.js` |
| After a panel-UI edit (opt-in) | `bash .claude/skills/security-fix/scripts/visual-qa/run.sh` |
| Before any edit (mandatory, no git) | `bash .claude/skills/security-fix/scripts/backup.sh` |

The 6 syntax-checkable files: `sidepanel.js background.js content.js snip.js parser.worker.js changelog.js` (the ES-module `companion-preview.js` is excluded — `node --check` treats input as CommonJS).

## References (load on demand)

- **`references/invariants.md`** — the DO-NOT-BREAK list. Load in Phase A; every audit agent loads it too.
- **`references/debug-checklist.md`** — correctness / MV3-lifecycle checklist (Agent 1).
- **`references/performance-checklist.md`** — hot-path / ReDoS / memory checklist (Agent 2).
- **`references/security-checklist.md`** — key-handling / validation / XSS / CSP checklist (Agent 3).
- **`references/severity-rubric.md`** — Critical/High/Medium/Low definitions. Load in Phase D.
- **`references/report-template.md`** — the `AUDIT-REPORT.md` skeleton. Copy in Phase D.
