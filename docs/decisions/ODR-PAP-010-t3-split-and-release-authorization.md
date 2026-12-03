# ODR-PAP-010 — Owner Decision Record: T3 split and first release authorization

**Status:** APPROVED — the maintainer filled §2 and approved this record in session on
2026-12-03 (recorded in §5). It is the T3 evidence required by
[ODR-PAP-007](ODR-PAP-007-pap-verifier-packaging.md) §3 (trigger T3). The draft was published
by [#344](https://github.com/agent-federation/contract-builder/pull/344) (2026-12-03).
**Date:** 2026-12-03 (draft and decision date)
**Decision scope:** the physical split of the PAP v0.1 verifier out of `contract-builder` and
the authorization of its first public release: publication scope, runtime, repository/package
position relative to the split (RFC §9.1), maintainers, licence, release channel and the
first-release date. No code, schema, fixture or test change is authorized by this record;
each change lands through its own reviewed pull request.
**Baseline:** `contract-builder` main `79f8f72` (2026-12-03); T1 met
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
([`phase-2b-evidence.md`](../architecture/phase-2b-evidence.md)). T2 (a publishable release model) is **not met**:
the verifier runs from the checkout under Bun (`pap/bin/pap`), there is no build step, no
per-platform artifact, no published SHA-256 checksum, no offline install instructions and no
reproducible-build evidence; the verifier's `IMPLEMENTATION_DIGEST` is a hand-maintained
constant (`pap/src/version.ts:12–14`, surfacing as the `implementationDigest` property of
the checker identity). T3 (maintainer authorization) is this record; the maintainer filled
and dated it on 2026-12-03 (§2, §5).

The three design questions that blocked T2 build work are answered in §2.

## 2. Decisions

All decisions were made by the maintainer on 2026-12-03.

### 2.1 Publication scope and package identity

- **npm scope and package name:** `@agent-federation/pap-verifier`. The executable remains
  invocable as `pap` on `PATH` after install (RFC §9.1.5); the producer never ships the
  verifier as a subcommand of its own CLI (RFC §9.1).
- **Registry and channel:** both the npm public registry and GitHub Releases. The §9.1
  "pinned artifact + published SHA-256 checksum" requirement applies to both: the npm
  tarball and each release artifact carry a published SHA-256 checksum that can be checked
  offline.
- **Package contents:** compiled `dist/`, `schemas/`, `README`, `LICENSE`; the conformance
  fixtures and vectors (`pap/fixtures/pap-v0.1/`) ship with the release as versioned,
  checksummed release inputs per ODR-PAP-007 §6.4.
- **Artifact form per §9.1.3:** npm package with a Node-compatible `dist/` (no standalone
  binaries in v0.1.0).

### 2.2 Runtime: Node-compatible, not Bun-only

The released artifact is Node-compatible compiled JavaScript: a compile step (`tsc` to
`dist/`, `#!/usr/bin/env node` shebang, `exports`/`files` in the new package manifest —
issue #222 Scope 1–3). The in-repo development CLI stays Bun-only; the contract requires no
runtime (RFC §9.1.3) and the released form must run where Node exists. This choice fixes the
build, the digest inputs and the reproducible-build evidence before any build code exists.

### 2.3 Position relative to the split (RFC §9.1)

**Split first** (candidate (a) of the draft): the verifier is extracted into its own
repository (ODR-PAP-007 §6.2, history preserved where practical) and both the build model
and the first release are produced there. No interim publishing from `contract-builder`; the
§9.1 separate-project requirement is satisfied from the first release. The in-repo `pap/`
boundary and its tests stay in force until the extraction lands, then follow ODR-PAP-007
§6.6 (documented compatibility wrapper for `bun run pap` or its retirement).

### 2.4 Maintainers of the new project

- **Maintainers:** `zaebee` (human, merge authority) and `it-start` (the automation agent:
  pushes branches and authors pull requests; never merges and never enables auto-merge).
- **Merge policy:** the ODR-PROC-001 rule carries over unchanged — a human merges every pull
  request, and verifier code additionally passes the ODR-PROC-002 independent-family
  pre-review before merge.
- **Licence:** Apache-2.0, same as `contract-builder`.

### 2.5 Release channel and first release

- **Release channel and tag scheme:** GitHub Releases plus npm, semver tags `pap-vX.Y.Z`,
  per the ODR-PAP-007 §3 T2 row; every release publishes SHA-256 checksums and offline
  install/verify instructions.
- **Versioning start:** the first release is `0.1.0`, matching `VERIFIER_VERSION`
  (`pap/src/types.ts`); the new project's semver is independent of the engine's, per the
  RFC §9.1 version-surface table.
- **First release date (target):** December 2026 — after the split, the T2 build, and a C6
  re-run against the released bytes.
- **Signing:** deferred — RFC §9.1.1 makes a release signature optional in v0.1 and RFC
  §14.1 defers key management; checksums are the v0.1 verification mechanism.

## 3. What this record authorizes

By the maintainer's approval dated 2026-12-03, this record authorizes:

1. The physical split per §2.3: extract the verifier product into its own repository per
   ODR-PAP-007 §6.2, preserving the CLI surface, report schema and exit-code contract
   unchanged.
2. The T2 work in issue #222: the build step (Node-compatible `dist/`), checksum
   publication, offline install/verify instructions and reproducible-build evidence for the
   released bytes — implemented per the §2 decisions.
3. The mechanical derivation (or bound verification) of the checker's `IMPLEMENTATION_DIGEST`
   (`pap/src/version.ts`, exposed as `implementationDigest`) from the
   released closure, replacing the hand-maintained constant (`pap/src/version.ts`).
4. Re-pointing C6/Gate-3 evidence at the released artifact and closing Gate 2 in #43 when the
   release is published and verified (ODR-PAP-007 §6.5–§6.6).

Until the split lands, ODR-PAP-007's in-repo boundary and its guarantees (§4 of that record)
stay in force; nothing is published from this repository.

## 4. Non-goals

- This record does not change the verifier's behavior, schemas, fixtures, case set or any
  contract under `contracts/`, `profiles/` or `spec/`.
- It does not amend the RFC; §9.1 remains normative as written.
- It does not authorize the agent to merge or publish: the human merge rule
  (ODR-PROC-001) and the maintainer-only release action stay the gates.

## 5. Owner approval

**Decision:** APPROVED on 2026-12-03. The maintainer (`zaebee`) answered §2 in the working
session of 2026-12-03 and directed that this record be updated from DRAFT to APPROVED with
those values. The physical split and the T2 release work are authorized as scoped in §3; the
first public release itself remains a maintainer action.
