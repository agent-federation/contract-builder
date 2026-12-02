# Pipeline evidence — Phase 2b independent verification (#333 / ODR-PAP-007 T1)

**Status:** evidence record for [issue #333](https://github.com/agent-federation/contract-builder/issues/333) —
T1 of [ODR-PAP-007](../decisions/ODR-PAP-007-pap-verifier-packaging.md). It is a comparison record, not a certification, a gate
decision or a claim of semantic truth. **The batch is not accepted** under
[ODR-PAP-009](../decisions/ODR-PAP-009-phase-2b-conformance-profile.md) §2.6: two required comparisons do not agree, both on
the rust implementation (§5).
**Date:** 2026-12-02 (UTC). **Compared against:** `contract-builder` `d04c21e`.
**Related:** the Phase 2a record [`pipeline-evidence.md`](pipeline-evidence.md) (C6, #216); the case set
[`cases-phase2b.json`](../../pap/fixtures/pap-v0.1/cases-phase2b.json); the blind-lab handoff
[`audit/phase-2b/handoff-to-contract-builder.md`](https://github.com/agent-federation/blind-lab/blob/main/audit/phase-2b/handoff-to-contract-builder.md).

## 1. What the batch is

Three independent implementations written from the frozen Phase 2b bundle in blind-lab (no access to `pap/src/`,
to each other, or to the expected outcomes — withholding is verified per case in the handoff §6). Each produced an
Appendix C report and D.5 check records for all 17 cases of the Phase 2b set.

| language | repository | starting commit | result commit (branch) |
|---|---|---|---|
| Go | `agent-federation/contract-builder-independent-go-p2b` | `9ced621` | `04f57ef` (`pap-go-p2b-004`) |
| Python | `agent-federation/contract-builder-independent-py-p2b` | `490805e` | `ba23160` (`pap-py-p2b-003`) |
| Rust | `agent-federation/contract-builder-independent-rs-p2b` | `b3bb61c` | `a3f21ad` (`pap-rs-p2b-003`) |

Verified by this record: each branch still points at the stated commit, and the commit-archive tarball is
retrievable (`codeload`, HTTP 200). Archive SHA-256 (the values a pin would use):

| language | verifier id | implementationDigest | archive SHA-256 |
|---|---|---|---|
| Go | `pap.verifier.go` | `sha256:a1ec6bf103be29a554dd99882ec7e9c69b6a0bdcbc4e24b2c3748ad4761294c1` | `70621fe58c50bb1073a1efe287a7ff373e4867e0b504f0f55701cc43d99836d0` |
| Python | `pap.verifier.independent-py` | `sha256:b2292ccc2c055a26e83416fc9adb5fb1e160dcefed8809e564415b8d5abad650` | `79cae64b3e73faa785b35327a948259c38f2aca79e397ffeb0c8e1e0432c6c94` |
| Rust | `pap.verifier.rs-p2b` | `sha256:902c62f92e9d2be22cfabd3b833fd0a3c31ee38f2999ff2927a2f36de3f5a8da` | `d6f59cddb1c453b620d76c286b038dec67937b1be41bb05312afedc746b782c5` |

No `UNSUPPORTED` outcome appears in any delivered report for any required check on any case.

## 2. Method

- The comparison profile is ODR-PAP-009 §2.1–§2.3. This record does **not** re-implement it: it records what the
  delivered reports contain and where an independent check was made.
- `checkOutcomes` (exit code, verdict, check outcomes, coverage counters) was recomputed here from the 17 reports of
  each branch and compared with `cases-phase2b.json`: **0 differences on verdict** for all three implementations.
- `checkRecords` was recomputed independently here for every check, every case and every pair (subjectDigests
  `package` exactly and the arrays as `(id, digest)` sets; `checkVersion`; every `scope` member the RFC table names;
  the `source-span` witness set; the `recomputed-digest` subject multiset; the relation-violation list count and
  emptiness): **2 required differences** over 3 pairs — go↔rust and python↔rust on F03's `source-span` witness —
  plus 13 advisory entries, all §3 A3 violation-entry granularity, which the profile marks non-fatal. A second
  run with blind-lab's `tools/phase2b/compare_records.py` on the same branch snapshots reports the same 2 required
  differences.
  An earlier draft of this record listed four; that came from comparing the repaired-rust branch
  (`pap-rs-p2b-002-repair`) against the two current runs, which is a cross-snapshot comparison and not this batch.
- The specification claims behind each finding were checked against the RFC text and recomputed from fixture bytes,
  not taken from the handoff.

## 3. Case matrix — verdict against the oracle

‡ = the verdict agrees but a required §2.3 field does not (see §5). `full:false` is the implementation's own
`coverage.full` (the oracle's coverage is not part of the `checkOutcomes` profile).

| case | expect | go | python | rust |
|---|---|---|---|---|
| F01-unchanged | PASS | PASS | PASS | PASS |
| F02-artifact-byte | FAIL | FAIL | FAIL | FAIL |
| F03-source-byte | FAIL | FAIL | FAIL | FAIL |
| F04-input-byte | FAIL | FAIL | FAIL (full:false) | FAIL |
| F20-producer-mismatch | FAIL | FAIL | FAIL | FAIL |
| F71-integrity-claim-mismatch | FAIL | FAIL | FAIL (full:false) | FAIL |
| F05-quote-span | FAIL | FAIL | FAIL | FAIL |
| F73-check-span-out-of-range | FAIL | FAIL | FAIL | FAIL |
| F74-claim-binding-duplicate | FAIL | FAIL | FAIL | FAIL ‡ |
| F44-no-provenance | INCOMPLETE | INCOMPLETE (full:false) | INCOMPLETE (full:false) | INCOMPLETE (full:false) |
| F06-relation-edge | FAIL | FAIL | FAIL | FAIL |
| F75-claim-duplicate-entity | FAIL | FAIL | FAIL | FAIL |
| F76-claim-relation-unknown | FAIL | FAIL | FAIL | FAIL |
| F77-claim-relation-kind-mismatch | FAIL | FAIL | FAIL | FAIL |
| F78-claim-inverse-missing | FAIL | FAIL | FAIL | FAIL |
| F79-claim-inverse-kind-mismatch | FAIL | FAIL | FAIL | FAIL |
| F45-no-relations | INCOMPLETE | INCOMPLETE (full:false) | INCOMPLETE (full:false) | INCOMPLETE (full:false) |

## 4. Specification findings

**F-A — Appendix E.3 closure framing is under-specified (RFC gap, no implementation defect).**
RFC §5.8 and Appendix H describe the closure as "kind/id/version, sorted file records `(path, LF-normalized bytes)`,
sorted dependency records" but do not state the record tag (`extension`) or that the file payload enters as bytes.
All three implementers side-stepped it with a placeholder in the first batch rather than guess; all three reproduce
E.3 once the tag is known. This is a specification gap to record for the RFC; it does not fail the Phase 2b
comparison, because the profile compares checker identity only within an implementation (§2.4).

## 5. Where the batch fails ODR-PAP-009 §2.6

**F-B — rust reports the manifest digest where the RFC requires the raw-source digest (required, `checkRecords`).**
RFC §5.5 / §5.2: `sources[].digest` is `rawSourceDigest = H("pap.source.raw.v1", raw source bytes)`; §7.1 forbids
LF normalization there. Recomputed on the F03 fixture bytes here, `H("pap.source.raw.v1", bytes)` =
`sha256:73e7f559…`, while the manifest declares `sha256:d7a4ee24…` (F03 changes the source without re-declaring it).

| impl | `source-span.sourceDigest` on F03 |
|---|---|
| go | `sha256:73e7f559…` — correct |
| python | `sha256:73e7f559…` — correct |
| rust | `sha256:d7a4ee24…` — the declared value, not the witness value |

**F-C — `scope.evaluated` after an invalid range: the evidence table vs the step-4 sentence (advisory per profile).**
RFC §8.5 step 2 fails a binding whose range is invalid, step 4 says it emits no span, and the evidence table says
one `source-span` per **evaluated** binding. The three implementations read this differently: all report
`bindings: 1` and zero spans on F73, python and rust (on the repaired branch) report `evaluated: 0`, go reports
`evaluated: 1`. Under ODR-PAP-009 §2.3 this is **advisory** — "whether a binding whose range is invalid emits a
span at all" is §3 A2 — so it does not fail the batch by itself; it does show that `evaluated` needs one stated
meaning in the RFC, because go's count contradicts its own empty witness list.

**F-C′ — the diagnostic behind the failed binding (recorded, outside the profile's compared set).**
The RFC names `pap.check.span-out-of-range` as the code for a failed range (Appendix J.3) and the reference emits it
in the report's diagnostics; on F73 py reports `pap.check.failed` while the reference reports `pap.check.failed`
**and** `pap.check.span-out-of-range`, and neither go nor rust reports the specific code. ODR-PAP-009 §2.3 does not
compare check-record diagnostics, so this is a Phase 2c/2d evidence-surface gap to add to the profile, not a Phase
2b failure.

**F-D — rust fails the duplicate binding at the wrong level (required, `checkRecords`).**
Appendix D.1 and J.3 bind `pap.claim.binding-duplicate` to the **check** and make it `FAIL`. On F74 rust reports
all three checks `PASS` with `integrity.package: FAIL` and an empty `diagnostics[]`; go and python report
`source-quote: FAIL` as the RFC requires. The verdict agrees (`FAIL`); the evidence does not.

**F-E — python reports `coverage.full: false` on F04 and F71 (recorded, not a required §2.3 field).**
python sets `integrity.artifacts` and `sources.integrity` to `NOT_EVALUATED` once `integrity.package` is `FAIL`;
go, rust and the reference report both as `PASS` (artifact and source digests verified correct). The object is
"decided" under RFC §7.5 unless its sub-statuses are `NOT_EVALUATED`, so python's reading is defensible only if
`NOT_EVALUATED` also covers a dimension the implementation chose not to compute. Verdict is `FAIL` either way.

The blind-lab handoff §3 calls F-C a go-only defect and F-B a go+rust defect. Run on the delivered branches,
F-B is rust only (go's F03 was fixed in `PAP-GO-P2B-004`) and F-C is advisory under the profile, not a required
failure. These corrections are recorded here because this record is what T1 will be read from.

## 6. What this does and does not establish

- It establishes that three implementations written from the RFC alone each produced an Appendix-C-valid report
  with D.5 check records on all 17 cases, agree with the oracle on every verdict, and never report `UNSUPPORTED`.
- It **does not** accept the batch: F-B and F-D are required comparisons that do not agree (both on rust), so
  ODR-PAP-009 §2.6 is not met. T1 stays open.
- It does **not** close Gate 2, publish a verifier or promote any CORE-000 claim to `independently_verified`.
- It does **not** verify the delivered `CHECKER_IDENTITY.md`/`SELF_CHECK.md` documents against the code: their
  digests were not recomputed here. The identity fields a pin would use are recorded in §1 as the implementations
  claim them.

### Comparability caveats (carried from the handoff)

- The model differs from Phase 2a (`beam-free` was retired; these runs used `beam-contributor`, which trains on
  request data), so the batch is not comparable with Phase 2a on the model axis; one model family throughout.
- The brief changed between batch attempts (v2 added the checker-identity requirement); the earlier `*-p2b-001/002`
  branches are a different batch and are not compared.
- The harness changed during the batch (three blind-lab infrastructure defects fixed before these runs).
- The batch shows implementation independence, not team independence: one owner, one harness, one model family.

## 7. Reproduce

```bash
# reports of one implementation, read at the handed-off commit
git clone https://github.com/agent-federation/contract-builder-independent-go-p2b
git -C contract-builder-independent-go-p2b show origin/pap-go-p2b-004:reports/F03-source-byte/report.json

# the §2.3 cross-implementation comparison, with the profile's own rules
python3 tools/phase2b/compare_records.py --run go=<go-repo> --run python=<py-repo> --run rust=<rs-repo>
```

The oracle values are `pap/fixtures/pap-v0.1/cases-phase2b.json`. The comparison tool is blind-lab's; this
repository does not yet implement the `checkRecords` mode in `pipeline/independent.ts` (ODR-PAP-009 §4, issue #333).

## 8. Open decision for T1

The remaining gaps are ordinary implementation defects, not further specification gaps, so two routes close them:

1. **A fresh blind batch** with a brief that names the three evidence-table rules explicitly (F-B source digest,
   F-C evaluated count, F-D check-level duplicate). This keeps the result blind and is the route the batch's own
   honesty rule prefers.
2. **An audit-guided repair** that is recorded as "independent baseline + audit-guided repairs" and never presented
   as a blind result. On the delivered branches the only required gaps are rust's: the `source-span.sourceDigest`
   (F-B) and the check-level duplicate binding (F-D). A repaired rust branch, `pap-rs-p2b-002-repair` at `279d94e`,
   already exists for F-D; it would need F-B and a re-run of this comparison before it could stand in.

The route is the maintainer's to choose; this record does not pre-empt it.