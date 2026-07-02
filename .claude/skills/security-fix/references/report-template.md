# AUDIT-REPORT.md template

Copy this skeleton to the repo root as `AUDIT-REPORT.md` in Phase D and fill it in.
Keep every `file:line`, keep the "No-issue-found" and "Could not verify statically"
sections first-class — an honest audit reports what it *cleared*, not only what it flagged.

```markdown
# Dev Companion — security-fix Audit Report
_Generated: <ISO date> · Mode: autonomous|guided|audit-only · Scope: <files or "whole extension minus vendor/">_

## Preflight
- Version control: NOT a git repo → backup at `<path>`  (or: `git init` performed)
- Baseline `verify.sh`: PASS | FAIL  (node --check ×6 + parser-sync 13 fixtures)
- CLAUDE.md invariants loaded: yes

## Summary
| Severity | Found | Fixed | Deferred | Rejected (invariant) |
|----------|-------|-------|----------|----------------------|
| Critical |       |       |          |                      |
| High     |       |       |          |                      |
| Medium   |       |       |          |                      |
| Low      |       |       |          |                      |

## Findings

### CRITICAL
#### C1 — <title>   [debug|performance|security]
- **file:** path:line
- **issue:** …
- **why:** …
- **fix:** …
- **invariant:** none | <rule + how respected>
- **confidence:** high|medium|low
- **verify:** <command>
- **status:** ☐ open  ☐ fixed  ☐ deferred  ☐ rejected (invariant conflict: …)

### HIGH
#### H1 — …

### MEDIUM
#### M1 — …

### LOW
#### L1 — …

## No-issue-found (verified clean)
Explicitly list checklist items confirmed OK, e.g.:
- ReDoS guard intact — `sidepanel.js` highlightCode negated classes exclude `\\`.
- Port gating complete — `AI_STREAM` onConnect requires sender.id + extension-page.
- Key store: no plaintext `storage.local.set` of `key_*`; redactSecrets covers all error text.
- WebGL disposed on preview close (dispose + forceContextLoss).
- (…one line per cleared item…)

## Could not verify statically (needs a live browser / headless harness)
- Streaming SSE round-trip against a real provider.
- OAuth consent + token refresh (Gemini sign-in, Gmail send).
- Quota-degraded `persistChat` (image-stripped retry).
- Image generation (DALL·E 3 / Imagen) end-to-end.

## Fix-tracking checklist
- [ ] C1 …
- [ ] H1 …
(checked off as Phase F applies + Phase G verifies each)

## Verification log
- Baseline: `verify.sh` → PASS
- After C1: `node --check <file>` → PASS ; `parser-sync` → PASS
- Final: `verify.sh` → PASS
```
