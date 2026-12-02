# ODR-PIP-001 — Owner Decision Record: a PASS report with warnings is not accepted

**Status:** APPROVED — the maintainer chose option B in the project-owner conversation on
2026-12-02; this record is the durable form of [#332](https://github.com/agent-federation/contract-builder/issues/332).
**Date:** 2026-12-02 (UTC)
**Decision scope:** the CORE-000 acceptance gate (`pipeline/gate.ts`, `gate:core000`): what
`ACCEPTED` requires of a verifier report's `diagnostics[]` and `limitations[]`. No verifier,
schema, diagnostic, verdict-model or packer change.
**Baseline:** `contract-builder` main `d235ddb` (2026-12-02).
**Related:** [#332](https://github.com/agent-federation/contract-builder/issues/332) (this
decision), [#204](https://github.com/agent-federation/contract-builder/issues/204) (C3, which
introduced the gate), [#135](https://github.com/agent-federation/contract-builder/issues/135)
(closed by #330/#331), [#330](https://github.com/agent-federation/contract-builder/pull/330) (found
the divergence), [ODR-PAP-006](ODR-PAP-006-pap-verdict-model.md) (verdict and coverage semantics),
[`sdlc-pipeline.md`](../architecture/sdlc-pipeline.md) §5 and §9 D5a.

## 1. Context

`gate:core000` is the only producer of an acceptance decision ([`sdlc-pipeline.md`](../architecture/sdlc-pipeline.md)
§5, D4/D5a). It reads a schema-validated verifier report and never imports the verifier.

Until this record, the two consumers of one report disagreed about a `PASS` report that still
carries a warning:

- `pipeline/ci.ts` (`assertCleanPass`) fails on any `diagnostics[]` or `limitations[]` entry;
- `pipeline/gate.ts` treated only `pap.package.limit-exceeded` as a stop, so any other entry
  produced `ACCEPTED` with `reasons: []`;
- D5a as written says the gate "blocks on any non-PASS and does not silently allowlist expected
  limitations".

The concrete case is an undeclared file. RFC §4.3.3 and corpus case F31 make it a warning
`pap.package.undeclared-file`: the file is not read and the verdict stays `PASS`. A package
carrying one therefore verified `PASS` and was accepted by the gate with no reason, while the
reference CI job rejected the same bytes. [#330](https://github.com/agent-federation/contract-builder/pull/330)
pinned that behaviour as a characterization and named it an open decision.

## 2. Decision

**Option B: a report that claims `PASS` but carries a diagnostic or limitation other than a limit
stop is `NOT_ACCEPTED`, with a reason naming the offending entries.**

- The clean report of the CORE-000 packer (no diagnostics, no limitations) stays `ACCEPTED`.
- A `pap.package.limit-exceeded` entry keeps its existing reason
  (`report records limit-stopped scope (pap.package.limit-exceeded)`); the new reason does not
  duplicate it, so one stop produces one reason.
- The rule is about the report's contents, not the severity: a warning and an error are treated
  alike, because a `PASS` report that carries either has left something beyond the required set
  unevaluated or unaddressed.
- The rule applies to every report, not only to a `PASS` one: a non-`PASS` report already fails
  with its own verdict reason, and naming the offending entries next to it is accurate, not
  misleading.
- Rejected: **A** (keep the behaviour, leave the two consumers disagreeing) and **C** (an explicit
  allow-list of tolerated codes — more policy surface than this pipeline needs while no tolerated
  code exists).

This record does not change the verifier: an undeclared file is still a warning and the verdict is
still `PASS` (RFC §4.3.3, F31). It changes what the acceptor does with such a report.

## 3. Consequences

- The gate now agrees with `pipeline/ci.ts` on every report shape: both reject a report that is
  not clean, and the decision document names why.
- `package-fail-closed.test.ts` (merged in #330) changes from a characterization to a failure
  path: the undeclared-file case asserts `NOT_ACCEPTED` and the new reason.
- A package with a tolerated-but-warned condition cannot be accepted until either the condition
  disappears or a future, dated decision introduces an explicit tolerance policy (option C).
- The `pipeline` CI job's `determinism` step and the gate now fail for the same reason, so an
  unexpected warning fails the same way everywhere instead of only in CI.

## 4. Non-goals

- No change to the verifier, its schemas, diagnostics, verdict model or corpus, and none to the
  producer or the package format.
- No new tolerance list, no per-code policy, no severity threshold.
- Not a change to who accepts: a human owner still accepts in v0.1 (D4).

## 5. Verification

- Gate table tests: a warning-only `PASS` report is `NOT_ACCEPTED` and names the code; a limit stop
  keeps its single existing reason; the clean report is still `ACCEPTED` with no reasons.
- `package-fail-closed.test.ts` runs the case end to end on a real packed package: the verifier
  still reports `PASS` with the warning, and the gate now returns `NOT_ACCEPTED`.
- `bun test`, `bun run pap:test`, `bun run pipeline:test` and the `pipeline` CI job are green.

## 6. Owner approval

The maintainer chose option B in the project-owner conversation on 2026-12-02, and it is recorded
in [#332](https://github.com/agent-federation/contract-builder/issues/332). This record states the
binding rule for the gate; implementation is the pull request that cites #332.
