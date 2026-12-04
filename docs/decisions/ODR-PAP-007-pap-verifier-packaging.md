# ODR-PAP-007 — Owner Decision Record: PAP verifier packaging deferral

**Status:** APPROVED — the maintainer's D8 directive in issue [#270](https://github.com/agent-federation/contract-builder/issues/270) (2026-11-09) records the decision to defer the physical split and the trigger conditions; this record publishes the durable decision and its evidence. It authorizes documentation updates only.
**Date:** 2026-11-09 (UTC)
**Decision scope:** PAP v0.1 verifier packaging boundary — the RFC §9.1 conformance status, the trigger conditions for a physical split and release, the boundary guarantees the deferral relies on today, residual risks and limitations, and the migration outline. No `pap/src`, schema, fixture, test, spec, profile, contract or generated-artifact change.
**Baseline:** `contract-builder` main `39e8d74` (the PAP verify module split, [#269](https://github.com/agent-federation/contract-builder/pull/269); 2026-11-09).
**Related:** [#270](https://github.com/agent-federation/contract-builder/issues/270) (this slice), [#170](https://github.com/agent-federation/contract-builder/issues/170) (stream D), [#43](https://github.com/agent-federation/contract-builder/issues/43) (PAP roadmap, Gate 2), [#137](https://github.com/agent-federation/contract-builder/issues/137) (audit umbrella); [ODR-PAP-005](ODR-PAP-005-gate-3-closure-phase-2a.md) (Gate 3 Phase 2a closure), [ODR-PROC-002](ODR-PROC-002-independent-family-pre-review.md) (independent pre-review), [`delivery-governance.md`](../architecture/delivery-governance.md) D8 (design rationale), [`pipeline-evidence.md`](../architecture/pipeline-evidence.md) (C6 evidence), and [RFC §9.1](../architecture/portable-assurance-package-rfc.md#91-position-distribution-and-packaging).

## 1. Context

RFC §9.1 requires the PAP verifier to be a **separate open-source project**: its own repository, maintainers, release cadence and licence, versioned independently of the package format. Each platform release must publish a pinned artifact and a published SHA-256 checksum with verification instructions, the artifact must not depend on Contract Builder, installation and verification must work offline, and the installed binary must be invocable as `pap` on `PATH`.

The current implementation does not meet that packaging boundary and does not claim to. `pap/` is an in-repo product boundary; the root `package.json` exposes `pap` as a development script/bin only; there is no per-platform artifact, published checksum, separate release channel or independent verifier version. The verifier itself is implemented and tested for PAP v0.1 Tier B, and Gate 3 is PASSED for the Phase 2a case set ([ODR-PAP-005](ODR-PAP-005-gate-3-closure-phase-2a.md)); Gate 2, the separately distributed verifier release required by RFC §9.1, remains open.

The open question recorded here is therefore not whether §9.1 is satisfied — it is not — but **when the physical split and release are worth doing**. RFC §9.1 remains normative and unchanged; this record does not amend it or convert the in-repo arrangement into a conforming distribution.

## 2. Decision

**Defer the physical split.** Keep `pap/` as an enforced in-repo product boundary and keep `bun run pap` / `pap/bin/pap` as development entry points for the current phase. Do not publish a standalone verifier release, do not create a separate repository or package now, and do not claim RFC §9.1 conformance or Gate 2 closure.

The deferral is a scoped, recorded non-conformance, not a waiver: the §9.1 requirements stay normative, the in-repo boundary stays subject to the repository's tests, CI and independent-family pre-review, and the decision is revisited when all three trigger conditions in §3 hold.

## 3. Trigger conditions to revisit (all must hold)

The physical split and first release start only when **all three** conditions hold. A subset is not sufficient, and none is satisfied at this record's baseline.

| ID | Trigger | Evidence required | State at 2026-11-09 |
|---|---|---|---|
| T1 | **Phase 2b/2c stability, independently demonstrated.** The Gate-3 independent set evaluates the three required checks (not only the Phase 2a package/integrity surface) against the same package shape, with a stable caseload and no open P0/P1 check-semantics problem; the C6 evidence record is refreshed to that scope. | The independent implementations report evaluated check outcomes for `pap.check.digest-integrity/1`, `pap.check.source-quote/1` and `pap.check.relation-consistency/1`; the refreshed [`pipeline-evidence.md`](../architecture/pipeline-evidence.md) records the comparison and any remaining `UNSUPPORTED`/`NOT_EVALUATED` dimensions explicitly. | **Met** (2026-12-03). The three independent implementations evaluate all three required checks on the 17-case set and agree on every required comparison ([`phase-2b-evidence.md`](../architecture/phase-2b-evidence.md)). At 2026-12-02 this row read "not met": C6 was Phase 2a only and the checks reported `UNSUPPORTED` ([`pipeline-evidence.md`](../architecture/pipeline-evidence.md) §4–§5). |
| T2 | **A publishable release model.** The D1 release policy is exercised for the verifier: a versioned artifact can be built and published with a published SHA-256 checksum, offline install/verification instructions and reproducible-build evidence, so a release can be checked against its checksum and rebuilt. | A release channel and version/tag (`pap-…`), per-platform artifact(s), published checksums, an offline install/verify procedure, and reproducible-build evidence (H2 or equivalent) recorded for the released bytes. | **Met** (2026-12-04). `@agent-federation/pap-verifier@0.1.0` is published on npm and as the `pap-v0.1.0` GitHub Release with `SHA256SUMS`, an offline install/verify procedure and a second, separately checksummed conformance-inputs artifact (step 4 of §6); `implementationDigest` is derived from the build closure, no longer a hand-maintained constant. H2 same-environment reproducibility is `REPRODUCIBLE_BYTE_IDENTICAL` and runs in CI. **Limits recorded rather than implied:** the `0.1.0` bytes predate that harness, so H2 attests the tree, not the published tarball; H2 covers same-environment only and says nothing about cross-platform or cross-version determinism (§6.6 step 3). |
| T3 | **Maintainer authorization for the split and release.** A dated maintainer decision authorizes the repository split, the release channel and the ownership/maintainer arrangement for the new project. | A new ODR or an explicit maintainer directive naming the split and first release, including the new project's maintainer/team and licence. | **Not met.** This record authorizes the deferral and documentation only; it does not authorize a split or a release. |

The decision stays in force until all three hold. If any one changes, or a maintainer wants to revisit the deferral earlier, the change is recorded as a new dated decision; it is not inferred from a code or CI change.

**Reading T1.** #270's parenthetical names the Gate-3 set and the C6 record as the evidence for Phase 2b/2c stability. Both exist, but the C6 record is Phase 2a only and the independent implementations report the three required checks `UNSUPPORTED`; this record therefore treats T1 as not met until the evidence covers those check outcomes. A maintainer who intends the existing Phase 2a evidence to satisfy T1 can record that as a new dated decision.

**T1 status at 2026-12-02 (#333).** A Phase 2b batch now exists: three independent implementations evaluate all three required checks on the 17-case set with no `UNSUPPORTED`, and every verdict agrees with the oracle. It was **not accepted** at that date: two required `checkRecords` comparisons disagreed, both on the rust implementation. The batch, the method and the findings are recorded in [`phase-2b-evidence.md`](../architecture/phase-2b-evidence.md). Closing T1 needs either a fresh blind batch whose brief states the three evidence-table rules, or an explicitly labelled audit-guided repair; that choice is the maintainer's.

**T1 status at 2026-12-03 (#333).** **Met**, on the repair route ODR-PAP-009 §8 left open. The three implementations were repaired under audit — Go `03a98d2`, Python `f44b3b3`, Rust `f97b37a`, each marked "independent baseline + audit-guided repairs" with its baseline commit left in history — and the repaired branches agree on every required §2.3 comparison between themselves, agree with the oracle on all 17 verdicts, and are identity-consistent in three places (binary, `CHECKER_IDENTITY.md`, all 17 reports). Acceptance rests on §2.6 as §2.7 defines it: agreement between the independent implementations, with the reference verifier not a participant.

What T1's trigger asked for beyond the check outcomes stays open and is recorded, not silently discharged: the Appendix E.3 closure framing gap (F-A) for the RFC, the `subjectDigests` meaning (A8, maintainer position in ODR-PAP-009), and the check-record diagnostic surface for Phase 2c/2d (F-C′). None of them is a required comparison, and none is closed by this decision. Evidence: [`phase-2b-evidence.md`](../architecture/phase-2b-evidence.md).

## 4. What the deferral relies on today

The in-repo arrangement is acceptable only because these boundary guarantees are enforced or evidenced now:

- **Verifier independence and the import boundary.** The verifier imports only `node:` built-ins and its own modules under `pap/src/`; it never imports `spec/`, `profiles/`, a renderer or a producer runtime, and it does not execute package-supplied code or use the network. This is stated in [`pap/README.md`](https://github.com/agent-federation/pap-verifier#readme) and exercised by the producer-free environment and sentinel-shim case F40 in [`pap/tests/conformance.test.ts`](https://github.com/agent-federation/pap-verifier/blob/main/tests/conformance.test.ts) and [`pap/tests/support.ts`](https://github.com/agent-federation/pap-verifier/blob/main/tests/support.ts).
- **Pinned runtime and dependencies.** The verifier has no third-party runtime dependency; its only required runtime is Bun, pinned by `packageManager` and CI (`bun@1.4.2`), and the repository lockfile pins the dependencies the engine and tests install. The verifier is a single TypeScript tree under `pap/src/`.
- **Deterministic report and exit codes.** The CLI contract is RFC §9: one JCS JSON document plus one LF for `--format json`, a fixed exit-code mapping (`0/1/2/3/4` for verdicts, `64/70/74` for usage/internal/I/O) with the required text lines, and a repeatable report with a pinned `--now`. The conformance corpus asserts the report shape, exact diagnostic sets, JCS-canonical stdout, repeated output and the required text lines.
- **Hostile-input handling.** Package content is treated as hostile data: paths are validated before filesystem calls, symlinks and non-regular files are rejected, and byte/count/JSON limits are enforced. A limit hit is `NOT_EVALUATED` with `pap.package.limit-exceeded`, never `PASS`; the rejection and conformance suites exercise these paths.
- **Repository gates and independent pre-review.** The verifier is covered by `bun test`, `bun run pap:test`, typecheck, Biome, docs links, coverage floors and `check:all`; changes under `pap/` also need the independent-family pre-review in [ODR-PROC-002](ODR-PROC-002-independent-family-pre-review.md) before a human merge. The agent does not merge.
- **C6 evidence, within its scope.** The reference verifier and the three independent Phase 2a implementations executed against the same CORE-000 package; all four agree on `packageIdentity` and on package/artifact/source integrity and availability ([`pipeline-evidence.md`](../architecture/pipeline-evidence.md)). This is why the in-repo boundary is credible for the current phase, but its Phase 2a scope is also why it does not satisfy T1.

These are code, test and review guarantees, not an operating-system sandbox or a separately distributed artifact.

## 5. Residual risks and limitations

*This section records the risks as assessed at this record's baseline (2026-11-09). Items 1–6 are
marked where a later dated change has overtaken them; the text is kept as written so
the baseline stays readable, rather than being rewritten to look prescient.*

1. **Explicit RFC §9.1 non-conformance.** There is no separate project, repository, maintainer/team, release cadence or independent licence; there is no per-platform artifact, published checksum or offline installable `pap` binary. Gate 2 remains open. Anyone consuming `pap/` from this repository is using a development boundary, not a conforming distribution. **Overtaken 2026-12-04.** The split, the separate repository and the published release now exist (§6.6 steps 2 and 3); Gate 2's closure is tracked in [#43](https://github.com/agent-federation/contract-builder/issues/43) and is not claimed here. What stays true is the caution about consuming `pap/` from this repository: that copy is still a development boundary (§6.6 wrapper decision).
2. **In-repo release cadence and version coupling.** The verifier moves with engine commits and has no independent release identifier or tag. `pap --version` reports the verifier version (`0.1.0`), not a released artifact; a consumer cannot pin a checksummed verifier artifact, and a later engine change can move the verifier without a verifier release. **Overtaken 2026-12-04.** The verifier now has an independent release identifier, tag and published checksum (§6.6 step 3); the released artifact's `--version` reports the derived `implementationDigest`.
3. **`implementationDigest` is hand-maintained.** The checker digest is a published constant in `pap/src/version.ts`, not recomputed from built bytes, and no test binds it to the source tree. A change to checker code must update it manually. It is excluded from cross-implementation comparison (RFC §13.6), so C6 does not validate it; a real release needs a mechanically reproducible digest. **Overtaken 2026-12-04.** `implementationDigest` is derived from the built closure, not hand-maintained (§6.6 step 3).
4. **C6 evidence is narrower than the trigger.** The independent implementations are Phase 2a only, report `UNSUPPORTED` for the three required checks, and share one owner/harness; report hashes depend on the run paths. H2 cross-environment reproducibility remains `NOT_TESTED`. C6 therefore supports the package/integrity claims it records, not the Phase 2b/2c stability T1 requires. **Partly overtaken 2026-12-04.** H2 same-environment reproducibility is evidenced and runs in CI; the C6 finding about Phase 2a scope is unchanged, and it is why C6 still does not support the T1 trigger.
5. **The boundary is review- and test-enforced, not isolated.** The no-producer-import rule is a reviewed invariant, and F40 proves no producer or runtime sentinel executed in the tested runs; neither is a static import gate or a sandbox for every future change. The in-repo location makes accidental coupling easier than a separate repository would. **Partly overtaken 2026-12-04.** The verifier now lives in its own repository, so the coupling risk moved with it; the review-and-test nature of the boundary is unchanged.
6. **No standalone distribution path.** Running the verifier requires a repository checkout and Bun; schemas, fixtures and conformance evidence are not published as a versioned, checksummed package. There is no released binary to verify offline against a published checksum. **Overtaken 2026-12-04.** Schemas, fixtures, vectors and the case corpus are published as a versioned, checksummed conformance-inputs artifact beside the npm package (§6.4; §6.6 step 3).
7. **Deferral drift.** An in-repo boundary can accumulate engine or producer assumptions over time. The pre-review, the import discipline and the trigger review must stay in force; if they erode, the deferral should be revisited before the formal triggers.

## 6. Migration outline when the triggers hold

1. **Freeze and record the starting point.** Tag or record the verifier head and version, the conformance result and the current C6 evidence before moving anything.
2. **Extract the product.** Move `pap/` (or an equivalent implementation) into its own repository/package, preserving history where practical and carrying `src/`, `bin/`, `schemas/`, `fixtures/` and `tests/`. Keep the CLI surface, report schema and exit-code contract unchanged; the producer must remain a non-dependency.
3. **Define the release channel.** Publish semver-tagged releases (for example `pap-vX.Y.Z`), per-platform artifacts, SHA-256 checksums and offline install/verify instructions; make the build reproducible and derive or verify `implementationDigest` from the released closure rather than a hand-edited constant.
4. **Publish the conformance inputs.** Version and checksum the schemas, fixtures, vectors and case corpus with the release so an independent implementer can work from the published artifacts.
5. **Re-run the evidence against the released artifact.** Point C6 and the Gate-3 comparison at the released artifact (its checksum and `implementationDigest`) rather than a repository checkout, and record the refreshed result; keep the independent verifier set runnable.
6. **Update the canonical text and status.** Update RFC §9.1 packaging/distribution text and the §13.7 publication rules, close Gate 2 in #43, update this ODR and the PAP README/status records, and retire or keep a documented compatibility wrapper for `bun run pap` / the root bin after a stated transition.
7. **Authorization checkpoint.** The first public release still requires the maintainer authorization in T3; the split does not complete the stream-D or Gate 2 work by itself.

### 6.6 Status of the migration (2026-12-03)

**Supersession note.** §3 says the split starts only when **all three** triggers hold, and T2 (a
publishable release model) is still unmet. The split nonetheless proceeded under a later, dated
maintainer decision: [ODR-PAP-010](ODR-PAP-010-t3-split-and-release-authorization.md) (APPROVED
2026-12-03) §2.3 chose "split first" — the verifier is extracted and **then** the T2 build model
and the first release are produced in the new repository. ODR-PAP-010 §3 item 1 authorizes exactly
that split. For this one question the later record supersedes §3's all-three precondition; §3
continues to govern the *release*, which still needs T2 and the T3 release action. Without this
note, §3 read on its own would make a split that has in fact been authorized look unauthorized.

Steps 1 and 2 are **done**, step 3 is **authorized but not built**, steps 4–6 are **pending**, and
step 7's checkpoint stays unmet for the release itself.

- **Step 1 (freeze).** T1 is met ([§3](#3-trigger-conditions-to-revisit-all-must-hold)); the
  verifier head `cc187cb:pap` (tree `90f9dd3`) is the split baseline.
- **Step 2 (extract).** [ODR-PAP-010](ODR-PAP-010-t3-split-and-release-authorization.md) §2.3
  authorized the split on 2026-12-03, and it landed as
  [#346](https://github.com/agent-federation/contract-builder/issues/346): the tree moved to
  [`agent-federation/pap-verifier`](https://github.com/agent-federation/pap-verifier) with its
  file history preserved and the product paths unchanged. The CLI surface, report schema and
  exit-code contract are proven unchanged by a byte-identical run of all 87
  `pap/fixtures/pap-v0.1/cases.json` cases against the in-repo implementation; the producer
  remains a non-dependency, enforced there by a ported import-boundary test.
- **Step 3 (release channel).** Authorized by ODR-PAP-010 §2.1/§2.2/§2.5 (npm
  `@agent-federation/pap-verifier`, GitHub Releases, `pap-vX.Y.Z`, Node-compatible `dist/`), and
  **built** on 2026-12-03/04. T2 is now met (§3). What exists, all in
  [`agent-federation/pap-verifier`](https://github.com/agent-federation/pap-verifier):
  - `@agent-federation/pap-verifier@0.1.0` on npm (`dist.integrity`
    `sha512-8AZQhawEEzQjcMVidhtmzi8472Pp9tLbcpWspqiC2UtOsdPAq+k2z1LrfFYfKOH7WCk/WKfLohn3XGqt0PsOBQ==`)
    and the `pap-v0.1.0` GitHub Release, carrying the tarball + `SHA256SUMS`, the
    conformance inputs + `CONFORMANCE-INPUTS.sha256` + `CONFORMANCE-MANIFEST.json`, and
    release notes. Offline check is `sha256sum -c` (GNU coreutils) or `shasum -a 256 -c`
    (stock macOS); install is `npm install` with no network and no Bun.
  - `implementationDigest` is derived from the build closure — 28 emitted modules,
    derived twice by `bun run build` and re-verified against the emit — not a
    hand-maintained constant.
  - H2 same-environment reproducibility: `bun run h2` builds in two fresh trees under pinned
    inputs (commit, Bun, Node, `bun.lock`, OS/arch) and reports
    `REPRODUCIBLE_BYTE_IDENTICAL`; it runs in CI.
  Tracked by [#222](https://github.com/agent-federation/contract-builder/issues/222) and
  [#347](https://github.com/agent-federation/contract-builder/issues/347); the implementation
  landed as [pap-verifier#7–#11](https://github.com/agent-federation/pap-verifier/pulls?q=is%3Apr+is%3Amerged).
  **Two limits stay on the record.** (1) The `0.1.0` tarball predates the H2 harness, so the
  H2 result attests the tree at the merged head, not those published bytes; the next release
  is the first that can carry the evidence. (2) H2 is same-environment by construction — the
  H2 definition in [`core-000-self-build-poc.md`](../architecture/core-000-self-build-poc.md)
  excludes cross-platform, cross-architecture and cross-Bun-version equality — so nothing here
  claims the artifact rebuilds identically on a different OS or toolchain.

**Wrapper decision for `bun run pap` (this is the "documented compatibility wrapper" step 6 asks
for).** The root `package.json` scripts `pap` and `pap:test`, the `pap` bin and the `pap/` tree
**stay in place as a compatibility wrapper** while the split settles. The wrapper is retired, and
this directory removed, by a separate pull request **not before 2027-01-15**. That date is the
earliest removal, not a deadline: removal is also conditional on (a) the new repository's CI green
on `main` with branch protection applied, (b) a re-run of the byte-for-byte parity check against
the new repository at the removal head, and (c) the maintainer confirming the parallel run. If
any condition is unmet on that date, the wrapper stays and the date is re-stated by a new dated
update to this section, not silently extended.

The reason for a transition window rather than an immediate removal: `bun run pap` is the entry
point the pipeline jobs, the C6 batch and any consumer checkout use today, and the new
repository cannot yet be installed from a release (step 3), so removing the in-repo copy before
that would leave no working path to the verifier from this repository.

**Dated update (2026-12-05): wrapper retirement prepared.** The retirement pull request
([#355](https://github.com/agent-federation/contract-builder/pull/355), branch
`chore/349-retire-pap`, drafted 2026-12-05) removes the `bun run pap` and `bun run pap:test`
scripts, the `pap` bin and the `pap/` tree, together with
`pipeline/tests/boundary.test.ts` (the same import-graph guarantee lives in the verifier
repository's own boundary test). It is opened as a **draft**: per this section the removal must
not land before **2027-01-15**, and the date is the earliest removal, not a deadline. The
conditions are recorded on the head of that branch: (a) `agent-federation/pap-verifier` CI
green on `main` with branch protection applied; (b) a byte-for-byte parity re-run of the
released `pap-v0.1.0` artifact against the removal head under the RFC §13.6 exclusions
(`checkerIdentity`, `verificationRecordIdentity`, `implementationDigest`, `checkerIdentities`,
`evaluatedAt`) — passing; (c) the maintainer's confirmation of the parallel run, which remains
a maintainer action at merge time. The wrapper is retired as of the pull request's merge date,
which must be on/after 2027-01-15 with the conditions above recorded; if any condition is
unmet, the wrapper stays and this section is re-stated by a new dated update.

## 7. Consequences and non-goals

- This record is documentation only: it changes no verifier behavior, schema, fixture, test, case set, spec, profile, contract or generated artifact.
- It does not close Gate 2, does not satisfy RFC §9.1, and does not make the in-repo verifier a released product.
- It does not change C6 or H3: the independent Phase 2a result remains `EXECUTED / UNSUPPORTED` and no claim is promoted to `independently_verified`. H2 is no longer `NOT_TESTED` — same-environment reproducibility is evidenced by `bun run h2` in the new repository's CI (§6.6 step 3) — but that result is about the verifier build, not about C6, and it does not show cross-platform or cross-version determinism.
- Until the three triggers hold, the enforced in-repo boundary and the independent pre-review stay in force. A future decision that changes the packaging boundary must be recorded as a new dated decision, not inferred from an implementation or CI change.

## 8. Authorized documentation changes

This record authorizes exactly these documentation updates; it authorizes no other file change:

| ID | File | Change |
|---|---|---|
| A1 | this record | Publish the deferral decision, trigger conditions, current guarantees, residual risks and migration outline. |
| A2 | [`pap/README.md`](https://github.com/agent-federation/pap-verifier#readme) | Replace the temporary-packaging paragraph with the recorded deferral, the three trigger conditions and the explicit §9.1 non-conformance. |
| A3 | [`docs/architecture/implementation-status.md`](../architecture/implementation-status.md) | Add the D8 snapshot update and the X6 deferred row linking this record. |
| A4 | [`docs/architecture/delivery-governance.md`](../architecture/delivery-governance.md) D8 | Point the design rationale at this durable decision record. |
| A5 | [`docs/architecture/portable-assurance-package-rfc.md`](../architecture/portable-assurance-package-rfc.md) §9.1 | Add a dated implementation-status note linking this record; the normative requirements remain unchanged. |

## 9. Owner approval

**Owner directive:** issue [#270](https://github.com/agent-federation/contract-builder/issues/270) (2026-11-09) directs the implementer to record the ODR with the decision to defer the physical split, the trigger conditions, the current boundary guarantees, residual risks including the explicit RFC §9.1 non-conformance, and the migration outline, and to update the PAP README and implementation-status links. This record implements that directive.

**Decision:** APPROVED on 2026-11-09 in issue [#270](https://github.com/agent-federation/contract-builder/issues/270). The record is published by the pull request that carries it; the physical split remains unauthorized until T1–T3 all hold.
