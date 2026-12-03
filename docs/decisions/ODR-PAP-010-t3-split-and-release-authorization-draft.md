# ODR-PAP-010 — Owner Decision Record: T3 split and first release authorization (DRAFT)

**Status:** DRAFT — prepared for the maintainer. Every `<TBD: maintainer>` field below is a
decision the maintainer must make and date; this record does not authorize anything until the
status changes to APPROVED with a dated maintainer directive or comment. It is the T3 evidence
required by [ODR-PAP-007](ODR-PAP-007-pap-verifier-packaging.md) §3 (trigger T3).
**Date:** 2026-12-03 (draft date; the decision date is `<TBD: maintainer>`)
**Decision scope:** the physical split of the PAP v0.1 verifier out of `contract-builder` and
the authorization of its first public release: publication scope, runtime, repository/package
position relative to the split (RFC §9.1), maintainers, licence, release channel and the
first-release date. No code, schema, fixture or test change is authorized by this record.
**Baseline:** `contract-builder` main `c8865d3` (2026-12-03); T1 met
([ODR-PAP-007 §3](ODR-PAP-007-pap-verifier-packaging.md), T1 row, 2026-12-03), T2 in progress
(issue [#222](https://github.com/agent-federation/contract-builder/issues/222), gap report
2026-12-03).
**Related:** [#222](https://github.com/agent-federation/contract-builder/issues/222) (T2
packaging), [#43](https://github.com/agent-federation/contract-builder/issues/43) (PAP
roadmap, Gate 2), [ODR-PAP-007](ODR-PAP-007-pap-verifier-packaging.md) (deferral and
triggers), [RFC §9.1](../architecture/portable-assurance-package-rfc.md#91-position-distribution-and-packaging),
[ODR-PROC-001](ODR-PROC-001-branch-protection-and-agent-merge.md) (branch protection and
agent merge).

## 1. Context

ODR-PAP-007 deferred the physical split until three triggers hold. T1 (Phase 2b/2c stability,
independently demonstrated) is **met** as of 2026-12-03 on the audit-guided repair route
(`docs/architecture/phase-2b-evidence.md`). T2 (a publishable release model) is **not met**:
the verifier runs from the checkout under Bun (`pap/bin/pap`), there is no build step, no
per-platform artifact, no published SHA-256 checksum, no offline install instructions and no
reproducible-build evidence; the verifier's `IMPLEMENTATION_DIGEST` is a hand-maintained
constant (`pap/src/version.ts:12–14`, surfacing as the `implementationDigest` property of
the checker identity). T3 (maintainer authorization) is this record, and it is empty until
the maintainer fills and dates it.

Three design questions block any T2 build work. They are recorded here so the maintainer
answers them in one place, with the authorization, rather than by inference from the first
build PR:

1. **Publication scope** — what is published, under what name and channel (§2.1, §2.4).
2. **Bun-only vs Node** — the runtime contract for the released artifact (§2.2).
3. **Where the package lives relative to the split** — publish from this repository or from
   the new one (§2.3, RFC §9.1).

## 2. Decisions required from the maintainer

Each field is a maintainer decision. The implementer does not choose values and does not
start build code before all of §2 is filled and dated.

### 2.1 Publication scope and package identity

- **npm scope and package name:** `<TBD: maintainer>` (for example `@<scope>/pap-verifier`; the
  RFC §9.1 requires the executable to be invocable as `pap` on `PATH` after install; the
  producer MUST NOT ship the verifier as a subcommand of its own CLI).
- **Registry and channel:** `<TBD: maintainer>` (npm public registry, GitHub Releases, or
  both; the §9.1 "pinned artifact + published SHA-256 checksum" requirement applies to
  whichever channel is chosen, and the checksum MUST be published where it can be checked
  offline).
- **Package contents:** `<TBD: maintainer>` — expected candidates to decide between:
  compiled `dist/` + `schemas/` + `README` + `LICENSE`; whether the conformance fixtures and
  vectors (`pap/fixtures/pap-v0.1/`) ship inside the package or as a separate checksummed
  release input (ODR-PAP-007 §6.4 leans to publishing them versioned with the release).
- **Artifact form per §9.1.3:** `<TBD: maintainer>` — npm package, standalone compiled
  binary per platform, or both. §9.1.3 allows any form; conformance is §4–§12 plus vectors,
  not the build form.

### 2.2 Runtime: Bun-only vs Node

- **Decision:** `<TBD: maintainer>`. Today the verifier is Bun-only by construction: the bin
  shebang is `#!/usr/bin/env bun` (`pap/bin/pap:1`), sources are TypeScript executed directly,
  and the repository pins `bun@1.4.2` via `packageManager`. RFC §9.1.3 requires no runtime of
  the *contract* and allows "a standalone Bun/TypeScript binary" for the reference
  implementation, so Bun-only is RFC-conforming if it ships as an artifact a consumer can run
  without a repository checkout.
- **Consequence if Node-compatibility is required:** a compile step (`tsc` to `dist/`, Node
  shebang, `exports`/`files` in the new package manifest) — issue #222 Scope 1–3. This
  changes the build, the digest inputs and the reproducible-build evidence, so it must be
  decided before any build code exists.

### 2.3 Position relative to the split (RFC §9.1)

- **Decision:** `<TBD: maintainer>`. §9.1 requires the verifier to be a separate open-source
  project: its own repository, maintainers, release cadence and licence, versioned
  independently of the package format. ODR-PAP-007 §6 sketches the migration (freeze and
  record the starting point, extract `pap/` preserving history, define the release channel,
  publish conformance inputs, re-point C6 evidence at the released artifact).
- The candidate positions are: (a) split first, then build and publish from the new
  repository; (b) build the release model in this repository, authorize the split, then
  publish from the new repository; (c) publish from this repository as an interim channel.
  The maintainer picks one and dates it. Position (c) conflicts with the §9.1 separate-project
  requirement if left in place past the first release; if chosen, it needs an explicit expiry
  recorded here.

### 2.4 Maintainers of the new project

- **Maintainer(s)/team:** `<TBD: maintainer>`
- **Code ownership and merge policy for the new repository:** `<TBD: maintainer>` — expected
  to carry over the ODR-PROC-001 rule (a human merges every pull request; an agent never
  merges and never enables auto-merge) and the ODR-PROC-002 independent-family pre-review
  gate for verifier code.
- **Licence:** `<TBD: maintainer>` — the engine repository is Apache-2.0 (`package.json`
  `license`); the new project may carry the same licence or a different one; §9.1 requires
  only that it has one and states it.

### 2.5 Release channel and first release

- **Release channel and tag scheme:** `<TBD: maintainer>` — ODR-PAP-007 §3 (T2 row) expects a
  release channel and `pap-…` version/tag scheme with per-platform artifacts and published
  checksums.
- **Versioning start:** `<TBD: maintainer>` — the verifier reports `0.1.0`
  (`pap/src/types.ts` `VERIFIER_VERSION`); decide whether the first release is `0.1.0` or a
  fresh number, and whether the new project's semver is independent of the engine's (it must
  be, per §9.1's version-surface table).
- **First release date (target):** `<TBD: maintainer>`
- **Signing:** `<TBD: maintainer>` — RFC §9.1.1: a release signature is encouraged but
  optional in v0.1; key management is deferred (RFC §14.1).

## 3. What this record authorizes once approved

Upon the maintainer's dated approval (status change + directive), this record authorizes:

1. The physical split per the §2.3 position: extract the verifier product into its own
   repository/package per ODR-PAP-007 §6.2, preserving the CLI surface, report schema and
   exit-code contract unchanged.
2. The T2 work in issue #222: the build step, artifact form, checksum publication, offline
   install/verify instructions and reproducible-build evidence for the released bytes —
   implemented per the §2 decisions.
3. The mechanical derivation (or bound verification) of the checker's `IMPLEMENTATION_DIGEST`
   (`pap/src/version.ts`, exposed as `implementationDigest`) from the
   released closure, replacing the hand-maintained constant (`pap/src/version.ts`).
4. Re-pointing C6/Gate-3 evidence at the released artifact and closing Gate 2 in #43 when the
   release is published and verified (ODR-PAP-007 §6.5–§6.6).

Until approval, ODR-PAP-007's deferral stays in force, no build code starts, and nothing is
published.

## 4. Non-goals

- This record does not change the verifier's behavior, schemas, fixtures, case set or any
  contract under `contracts/`, `profiles/` or `spec/`.
- It does not amend the RFC; §9.1 remains normative as written.
- It does not authorize the agent to merge or publish: the human merge rule
  (ODR-PROC-001) and the maintainer-only release action stay the gates.

## 5. Owner approval

`<TBD: maintainer>` — a dated maintainer directive or comment on this record's PR / issue
approving §2 as filled, changing the status from DRAFT to APPROVED.
