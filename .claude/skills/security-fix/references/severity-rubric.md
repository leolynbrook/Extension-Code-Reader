# Severity rubric

Rank every finding with this rubric. In **autonomous** mode, only **Critical** and **High**
findings at **`confidence: high`** and with `invariant: none` are auto-applied; everything
else goes into the report for a human.

### Critical
A shipped-or-reachable failure of a security or safety guarantee:
- Secret exposure — a key/token logged, returned to a content-script sender, or written to
  `storage.local` in plaintext; an error path that bypasses `redactSecrets`.
- Privilege escalation — a privileged worker handler or the `AI_STREAM` port reachable from a
  content-script sender (missing `sender.id` **or** extension-page check).
- A broken core invariant that ships — `innerHTML` on model output, a CSP hole
  (`connect-src` wildcard / missing host used by code / dropped `default-src`), a plaintext
  key write.
- Main-thread freeze reachable from untrusted input — catastrophic-backtracking regex (ReDoS)
  over model/page text, or an unbounded loop/allocation on adversarial input.

### High
A real, demonstrated bug with user-visible breakage, or a security weakening with a precondition:
- Correctness: a hung skeleton (async handler that never resolves/rejects), a dropped/leaked
  port or listener, a lost storage write (unserialized read-modify-write), enum drift causing
  wrong routing, a parser-copy divergence.
- Security: a sanitizer gap that lets oversized/unbounded/typed-wrong input through, a
  CRLF/mail-header injection, an OAuth token placed in a URL, an over-broad scope/permission
  that the code doesn't need.
- Resilience: a fetch with no deadline, a reader not cancelled on error, a missing
  cancel-path that leaves a frozen half-answer.

### Medium
A latent bug behind an unlikely path, or a perf regression without a demonstrated trigger:
- A race only reachable under a specific interleaving already guarded elsewhere.
- A perf issue whose triggering input isn't shown (flag it, but note the missing repro).
- A missing defense-in-depth layer where a real backstop already exists.
- A `confidence: medium` correctness concern needing a runtime harness to confirm.

### Low
Robustness/clarity nits with no functional impact:
- Redundant-but-harmless code, a micro-optimization with no measured win.
- A comment/doc drifting from `CLAUDE.md`.
- Style inconsistencies (still respect the token/`toolButton()`/`showToast` conventions).

### Confidence (orthogonal to severity)
- **high** — statically provable from the code alone (e.g. "this regex backtracks", "this
  handler lacks the sender check", "this write isn't inside `withLock`").
- **medium** — likely but depends on data/timing not fully visible statically.
- **low** — needs a live browser / headless harness to confirm (streaming, OAuth, quota,
  image gen). These belong in the report's "Could not verify statically" section, never
  auto-applied.
