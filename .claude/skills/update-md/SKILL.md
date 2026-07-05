---
name: update-md
description: >-
  Updates the project's Markdown memory file (CLAUDE.md by default; also AGENTS.md /
  .cursorrules / README-style notes) to reflect recent progress, and prunes useless,
  redundant, or stale content. Use this skill when the user asks to "update CLAUDE.md",
  "update the project memory / notes with progress", "refresh CLAUDE.md", "document the
  recent changes in CLAUDE.md", "prune / clean up CLAUDE.md", "remove useless info from
  the docs", or "update AGENTS.md". Keeps the file a CURRENT-STATE description (never a
  changelog), fixes drift by verifying every claim against the actual code, removes cruft
  conservatively (organize, don't gut), and never deletes a documented invariant/constraint
  without explicit confirmation. Docs-only — it does not edit code or bump versions.
---

# update-md — keep the project-memory Markdown accurate and lean

Fold recent progress into the repo's Markdown memory file and strip what no longer earns
its place. The file is **project memory an agent reads first** — its value is being an
accurate, current-state map of the code, not a history of how it got there.

## The one rule everything follows from

**The memory file describes the CURRENT STATE, not a changelog.** When code changes, you
*rewrite the description of that area to match the new reality* — you do not append
"changed X to Y", dated entries, "recently added", or "as of this session". If a reader
can't tell your edit from text that was always there, you did it right.

## Before you touch anything

1. **Find the target file.** Default: `CLAUDE.md` at the repo root. Also recognize
   `AGENTS.md`, `.cursor/rules` / `.cursorrules`, `.github/copilot-instructions.md`, or a
   file the user names. If several exist, ask which (or update the one the user pointed at).
   If none exists and the user wants one created, say so and suggest `/init` rather than
   inventing structure here.
2. **Read the whole file first.** You need its voice, structure, and density before editing —
   match them. A dense, bulleted memory file stays dense; a prose one stays prose.
3. **Establish "what changed" (the progress to fold in).** In priority order:
   - **Git repo:** `git diff` (unstaged), `git diff --stat <last-doc-commit>..HEAD`, and
     `git log --oneline` since the file was last touched. This is the ground truth.
   - **No git:** diff against a backup if one exists (e.g. a `*.bak-*` sibling tree), or
     reconstruct the change set from the current session's edits.
   - Turn that into a short list of *areas that changed* (files, features, tokens, flags).

## Workflow

### 1. Fold in progress — rewrite, don't append
For each changed area, locate the passage that describes it and **edit it to the new
reality**. New feature with no existing home → add a bullet/row in the section it belongs
to, in the file's existing style. Removed feature → delete its description. Do **not** create
a "Recent changes" / "Changelog" section (a dedicated changelog file is the exception, if the
repo already keeps one — update that in its own format).

### 2. Drift sweep — verify every claim against the code
The most valuable thing this skill does is catch statements that no longer match the code.
For each claim you touch (and skim the rest):
- **Verify identifiers exist**: `grep` for every function, file, class, token, flag, message
  type, and `file:line` hint you keep or write. If it's gone or renamed, fix the doc.
- **Verify counts/enums/lists**: "the 4 X types", "exactly 8 hosts", mirrored enums, etc. —
  re-count against the source.
- **Verify diagrams/flows**: an arrow or step that names a message/handler the code no longer
  sends is drift — correct it (this is how the `MODE_UPDATE` diagram line and the
  `safeUrl` scheme wording got reconciled this session).
- **Never assert from memory.** If you're unsure what the code does now, read it.

### 3. Prune — remove what's useless, conservatively
Delete: duplicated phrases/words (e.g. a doubled token name), dead references to deleted
code, obsolete rationale for decisions that were reversed, and restatements that add nothing.
Tighten awkward sentences an earlier edit left behind. **Bias toward fix-inaccuracy over
delete; when in doubt, keep.** The user's standing steer is *organize and prune, don't gut* —
"don't strip everything." A memory file that's dense but accurate beats a short one that
dropped load-bearing detail.

### 4. Preserve — the things you must not lose
- **Documented invariants / constraints / "DO-NOT" rules.** These are the highest-value
  content. Never delete or weaken one as "cleanup" without explicit user confirmation. If a
  change made an invariant obsolete, flag it and ask — don't silently drop it.
- **The file's structure, section order, voice, and formatting.** Reuse existing headers,
  table shapes, and token/naming conventions. Your edits should be invisible as edits.
- **Cross-references** (`[[links]]`, "see X", file tables) that still resolve.

### 5. Verify the result
- Re-`grep` a sample of identifiers you wrote to confirm they exist in the code.
- Confirm no invariant/constraint block was removed (diff the file against its pre-edit state
  if you can).
- If the repo has a docs/link/format gate, run it. (This skill changes only Markdown — there
  is no code gate to run, but if the memory file is checked by a test, run that.)
- Skim the final file once for a human read: no duplicated words, no dangling "changed to",
  no contradiction between two sections.

## Guardrails (hard rules)

1. **Current-state, never a changelog.** No dated entries, no "recently", no before/after.
2. **Verify against code, not memory.** Grep before you write a claim.
3. **Invariants are sacred.** Never delete a documented constraint without explicit sign-off.
4. **Conservative deletion.** Fix > delete; when unsure, keep. Don't gut the file.
5. **Match the existing voice, density, and structure.** Edits must read as native.
6. **Docs-only.** Do not edit source or bump versions as part of this skill (that's a
   separate task); if a doc claim is wrong *because the code has a bug*, report the bug —
   don't "fix" the doc to match broken code.

## Quick checklist

- [ ] Read the whole memory file; know its voice/structure.
- [ ] Built the change-set (git diff / backup diff / session edits).
- [ ] Rewrote each changed area to current-state (no changelog phrasing).
- [ ] Drift sweep: every kept/added identifier, count, and flow verified against the code.
- [ ] Pruned duplicates / dead refs / obsolete rationale — conservatively.
- [ ] Invariants and structure preserved; edits read as native.
- [ ] Verified: identifiers exist, no invariant lost, file reads clean.
