# ODR-PAP-011 — Owner Decision Record: PAP v0.2 ratification

**Status:** APPROVED — the maintainer approved the v0.2 scope, compatibility statement and exact `pap --version` support line on 2026-12-25 (recorded in §5).
**Date:** 2026-12-25 (UTC)
**Decision scope:** ratify the PAP v0.2 delta and its contract package; fix the compatibility statement for PAP v0.1/v0.2; authorize the exact `pap --version` support line; authorize the remaining v0.2 release-preparation work. This record does not authorize a tag, GitHub Release or npm publication.
**Baseline:** `contract-builder` main `3b808da` (2026-12-25); `pap-verifier` main `4cd1d8d` (v0.2 implementation); proposal `agent-federation/.github` `docs/ontology/spike-b/PAP-V0.2-DELTA.md`.
**Related:** [PAP v0.2 delta proposal](https://github.com/agent-federation/.github/blob/main/docs/ontology/spike-b/PAP-V0.2-DELTA.md); [PAP v0.2 contract package](https://github.com/agent-federation/.github/tree/main/docs/ontology/spike-b/pap-v0.2); [pap-verifier #25](https://github.com/agent-federation/pap-verifier/issues/25) (release readiness), [#26](https://github.com/agent-federation/pap-verifier/issues/26) (V24c, closed), [#27](https://github.com/agent-federation/pap-verifier/issues/27) (this decision), [#28](https://github.com/agent-federation/pap-verifier/issues/28) (release preparation); [ODR-PAP-007](ODR-PAP-007-pap-verifier-packaging.md), [ODR-PAP-010](ODR-PAP-010-t3-split-and-release-authorization.md).

## 1. Context

Spike B established that the PAP v0.1 relation model cannot express edge identity, edge-scoped evidence, target-scoped approvals, qualifiers, scope or validity without loss. The v0.2 delta is the minimal verifier-checkable extension proposed from that work. It is additive within the RFC §4.9 compatibility model: v0.1 packages stay unchanged, v0.2 uses a new minor and optional features, and the report schema remains the v0.1 schema.

The `pap-verifier` implementation is merged (`4cd1d8d`), the V24c acceptance gap is fixed and closed (#26), and the package's release surface still says v0.1 only. The proposal previously said "no implementation is authorized"; that status is now stale. The release-readiness check (#25) correctly stopped at the missing owner decision and the release-preparation work.

## 2. Decisions

All decisions were made by the maintainer on 2026-12-25.

### 2.1 Format status

- The PAP v0.2 delta and the contract package in `agent-federation/.github/docs/ontology/spike-b/pap-v0.2/` are **RATIFIED** as the normative v0.2 contract.
- v0.2 is an **optional additive minor** under RFC §4.9, not a replacement of v0.1 and not a new major.
- The `.github` proposal documents change status from "proposal for ratification / contract proposal" to "ratified by ODR-PAP-011"; the contract text itself is not rewritten by this record.

### 2.2 Compatibility statement

- A v0.2 verifier supports **both PAP v0.1 and PAP v0.2**.
- v0.1 packages and v0.1 claim documents remain valid and are not re-interpreted.
- A package that uses any v0.2 feature MUST declare `papVersion: "0.2"` and the v0.2 claim documents.
- A v0.1 verifier MUST NOT return `PASS` for a v0.2 package; unsupported/newer input is refused as the existing version diagnostics require.
- A v0.2 claim document inside a package whose manifest says `papVersion: "0.1"` is `pap.package.claim-invalid` (V24c). A v0.1 claim document inside a `papVersion: "0.2"` package remains valid where the delta allows it (V24d).
- v0.2 adds evidence and recognition semantics only. It adds no trust, authority, admission or authorization claim; `PASS` remains a mechanical verification result.

### 2.3 `pap --version` support line

RFC §9.2 already defines the support line as "the exact supported `major.minor` values, comma-separated ascending, with no spaces". The v0.2 release therefore prints:

```text
papVersion support: 0.1, 0.2
```

`reportVersion support: 0.1` stays unchanged because the report schema is unchanged. The line changes only in the v0.2 release, together with `VERIFIER_VERSION = 0.2.0`, README/package description and `tests/cli.test.ts`. This is the explicit decision the frozen CLI surface required; no other `--version` field changes.

### 2.4 Release preparation

Authorize the work in [pap-verifier #28](https://github.com/agent-federation/pap-verifier/issues/28): version/package/README/schema-title updates, v0.2 release notes with H2 evidence, release-artifact template, refreshed H2 evidence on the pinned toolchain, candidate build and checksum/install verification. The release candidate is `0.2.0`.

The actual `pap-v0.2.0` tag, GitHub Release and npm publication remain **maintainer-only actions** after #28 and its independent review/sign-off. This record does not perform or pre-authorize them.

### 2.5 Evidence and ownership

- `.github` v0.2 contract package: ratified with this record.
- `contract-builder`: this ODR and the RFC §4.9/§9.2 reading.
- `pap-verifier`: the implementation, V24c/V24d tests, release preparation and H2 evidence.
- The v0.2 contract remains format-first: the verifier is the authority for verifier behavior, not a second source of the format.

## 3. What this record authorizes

By the maintainer's approval dated 2026-12-25, this record authorizes:

1. Ratification of the v0.2 delta and the `.github` v0.2 contract package.
2. The compatibility statement in §2.2 and the exact `papVersion support: 0.1, 0.2` line in §2.3.
3. The v0.2 release-preparation work in #28, producing a `0.2.0` candidate and evidence.
4. Closing pap-verifier #27 as decided and unblocking #28 under the stated release gate.

## 4. Non-goals

- No change to PAP v0.1 semantics, report schema, exit-code contract, import boundary or the verifier's trust/authority model.
- No tag, GitHub Release, npm publish or deployment.
- No claim that a `PASS` means truth, trust, authorization or legal enforceability.
- No new federation identity or authority artifact.

## 5. Owner approval

**Decision:** APPROVED on 2026-12-25. The maintainer (`zaebee`) approved the plan "PAP v0.2 ratification → `papVersion support: 0.1, 0.2` → #28 → release 0.2.0" in the working session and directed this record to be prepared as APPROVED. The maintainer retains the tag/Release/npm publication action.
