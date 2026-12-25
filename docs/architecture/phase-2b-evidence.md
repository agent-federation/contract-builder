# Pipeline evidence — Phase 2b independent verification (#333 / ODR-PAP-007 T1)

**Status:** evidence record for [issue #333](https://github.com/agent-federation/contract-builder/issues/333) —
T1 of [ODR-PAP-007](../decisions/ODR-PAP-007-pap-verifier-packaging.md). It is a comparison record, not a certification, a gate
decision or a claim of semantic truth. **The batch is accepted** under
[ODR-PAP-009](../decisions/ODR-PAP-009-phase-2b-conformance-profile.md) §2.6 as repaired on 2026-12-03: the three
implementations agree on every required comparison between themselves (§2.7), each agrees with the oracle on all 17
verdicts, and every record is identity-consistent. The repair is **audit-guided**, not blind, and one RFC-level
divergence remains as a recorded finding (§4.4, A8), not an acceptance failure.
**Date:** 2026-12-03 (UTC). **Compared against:** `contract-builder` `8e44774`.
**Related:** the Phase 2a record [`pipeline-evidence.md`](pipeline-evidence.md) (C6, #216); the case set
[`cases-phase2b.json`](https://github.com/agent-federation/pap-verifier/blob/main/fixtures/pap-v0.1/cases-phase2b.json); the blind-lab handoff
[`audit/phase-2b/handoff-to-contract-builder.md`](https://github.com/agent-federation/blind-lab/blob/main/audit/phase-2b/handoff-to-contract-builder.md).

## 1. What the batch is

Three independent implementations were written from the frozen Phase 2b bundle in blind-lab (no access to
`pap/src/`, to each other, or to the expected outcomes — withholding is verified per case in the handoff §6) and
then repaired under audit. Each produced an Appendix C report and D.5 check records for all 17 cases of the
Phase 2b set.

**This record describes the repaired state.** The blind baseline is kept in history and summarised in §4.1: a
repaired artefact is "independent baseline + audit-guided repairs" and is never presented as a blind result.

| language | repository | blind baseline | repaired result (branch) |
|---|---|---|---|
| Go | `agent-federation/contract-builder-independent-go-p2b` | `9ced621` → `04f57ef` | `03a98d2` (`pap-go-p2b-006`) |
| Python | `agent-federation/contract-builder-independent-py-p2b` | `490805e` → `ba23160` | `f44b3b3` (`pap-py-p2b-005`) |
| Rust | `agent-federation/contract-builder-independent-rs-p2b` | `b3bb61c` → `a3f21ad` | `f97b37a` (`pap-rs-p2b-005`) |

The identities, the archive hashes a pin would use and the per-repository repair contents are in §4.2, together
with the three-way identity check that makes them trustworthy. No `UNSUPPORTED` outcome appears in any repaired
report for any required check on any case.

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

‡ = the verdict agrees but a required §2.3 field does not (see §4.4). `full:false` is the implementation's own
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

## 4. Findings and their disposition

### 4.1 The blind baseline (2026-12-02)

The blind batch failed §2.6 on two required comparisons, both on rust: F-B (`source-span.sourceDigest`
carried the manifest value, not `H("pap.source.raw.v1", bytes)`) and F-D (a duplicate binding failed
`integrity.package` instead of the check). F-C and F-C' were recorded, and F-E was a coverage reading
difference in python. That state is in the history of this file; the record below supersedes it.

### 4.2 The repair (2026-12-03, audit-guided)

The three repositories were repaired on separate branches, each marked `independent baseline +
audit-guided repairs` with a `REPAIRS.md` table (finding → RFC anchor → file → what else was looked
at → contaminated). The baseline commits are not rewritten.

| language | repository | blind baseline | repaired result | verifier id | implementationDigest | archive SHA-256 of the repaired commit |
|---|---|---|---|---|---|---|
| Go | `contract-builder-independent-go-p2b` | `04f57ef` | `03a98d2` (`pap-go-p2b-006`) | `pap.verifier.go` | `sha256:029d237e2c2302c786b7977ed3572d3cd500006ce4eeec2a22669abdba9cd593` | `22c441a0b167f0e7a1432c46b706856961b7c5d035f5f1915280ff04fad9077d` |
| Python | `contract-builder-independent-py-p2b` | `ba23160` | `f44b3b3` (`pap-py-p2b-005`) | `pap.verifier.independent-py` | `sha256:3c37bca4df23cd59c8d5b05eb0da922f71ca5d6e4128b9ddd68534cd8eccdece` | `982f8fdac95be325f48a3fed040d4470260662d8369912f63379982a981b0ab9` |
| Rust | `contract-builder-independent-rs-p2b` | `a3f21ad` | `f97b37a` (`pap-rs-p2b-005`) | `pap.verifier.rs-p2b` | `sha256:db1bf70194780395d28dac34a7d7e497cbf3739f8355b51ebed541a4cc6f82f7` | `420d5da5c0bc39421299b0f9bb7d8b971f5953e89204affba26e1b147f883f41` |

What the repair changed, per implementation: Go and Python fixed F-C (an out-of-range binding was
counted as evaluated while emitting no span) and Python also fixed F-E; Rust fixed F-B, F-C and F-D.
Each branch carries a two-way D-P2A-1 self-check (`SELF_CHECK.md`) and the Appendix E.3 constants
recorded explicitly.

### 4.3 What was verified here, on the repaired branches

Rebuilt from clean clones and re-run against the 17 cases and the oracle:

| check | result |
|---|---|
| 17/17 verdicts and per-check outcomes against `cases-phase2b.json` | 0 differences, all three |
| `--print-identity` = `CHECKER_IDENTITY.md` = `verifier.implementationDigest` in all 17 reports | identical, all three |
| required §2.3 comparisons between the three implementations | 0 differences (13 advisory, all A3) |
| `UNSUPPORTED` for a required check anywhere | none |

A review round caught two document-level defects the batch's own reports had missed: the identity
documents in Go and Python still named the pre-repair digest, and all three branches carried
`reports/` generated by the pre-repair binary. Both are fixed on the repaired branches, which is why
the identity column above is checked in three places rather than two.

### 4.4 One divergence remains, recorded and not blocking (§2.7, A8)

All three implementations report the **manifest** digest in `subjectDigests` on the five cases where
declared and recomputed differ (F02, F03, F04, F20, F71); the reference reports the **recomputed**
one. The `recomputed-digest` witness carries both, so no verifier states anything false — the check
record just picks one meaning for a field that has no `declared`/`computed` pair.

Under §2.7 the reference is not a participant in §2.6, so this does not block acceptance. It is
recorded as **A8** in ODR-PAP-009 with the maintainer position: the recomputed identity is the reading
the RFC supports, and the field should be pinned by an RFC amendment rather than repaired into
agreement with the reference.

### 4.5 Still open from the blind batch

**F-A — Appendix E.3 closure framing is under-specified.** RFC §5.8 and Appendix H describe the
closure without naming the record tag (`extension`) or that the file payload enters as LF-normalised
bytes rather than as a hex digest. All three blind agents produced a different closure and all three
side-stepped with a placeholder until the brief required a derived identity. This is a specification
gap, not an implementation defect, and it is not closed by this batch.

**F-C′ — the diagnostic behind a failed range.** The reference emits `pap.check.span-out-of-range`
(Appendix J.3) for a binding whose range fails; the profile does not compare check-record
diagnostics, so the repaired implementations were not required to match it and did not all do so.
This is an evidence-surface gap for Phase 2c/2d, not a Phase 2b failure.

## 5. What this does and does not establish

- It establishes that three implementations written from the RFC alone each produced an Appendix-C-valid report
  with D.5 check records on all 17 cases, agree with the oracle on every verdict, and never report `UNSUPPORTED`.
- It accepts the batch under §2.6 as a **repair**, not as a blind result: the three repaired branches agree on
  every required comparison and every record is identity-consistent (§4.3). The blind baseline failed; the record
  keeps both states.
- It does **not** close Gate 2, publish a verifier or promote any CORE-000 claim to `independently_verified`.
- The identity documents *were* recomputed here on the repaired branches: each binary was rebuilt and its
  `--print-identity` compared with `CHECKER_IDENTITY.md` and with the `verifier` block of all 17 reports (§4.3).
  The single-blame history of `reports/` being stale is why the check is three-way.

### Comparability caveats (carried from the handoff)

- The model differs from Phase 2a (`beam-free` was retired; these runs used `beam-contributor`, which trains on
  request data), so the batch is not comparable with Phase 2a on the model axis; one model family throughout.
- The brief changed between batch attempts (v2 added the checker-identity requirement); the earlier `*-p2b-001/002`
  branches are a different batch and are not compared.
- The harness changed during the batch (three blind-lab infrastructure defects fixed before these runs).
- The batch shows implementation independence, not team independence: one owner, one harness, one model family.

## 6. Reproduce

```bash
# reports of one implementation, read at the handed-off commit
git clone https://github.com/agent-federation/contract-builder-independent-go-p2b
git -C contract-builder-independent-go-p2b show origin/pap-go-p2b-004:reports/F03-source-byte/report.json

# the §2.3 cross-implementation comparison, with the profile's own rules
python3 tools/phase2b/compare_records.py --run go=<go-repo> --run python=<py-repo> --run rust=<rs-repo>
```

The oracle values are `pap/fixtures/pap-v0.1/cases-phase2b.json`. The comparison tool is blind-lab's; this
repository does not yet implement the `checkRecords` mode in `pipeline/independent.ts` (ODR-PAP-009 §4, issue #333).

## 7. Outcome

The two routes that were open on 2026-12-02 were a fresh blind batch and an audit-guided repair. The
**repair** route was taken, on the grounds that the remaining gaps were ordinary implementation defects
decided by the RFC text, that a second blind batch on the same brief would reproduce the same reading
differences, and that the blind result stays in history as the baseline it is.

T1 in [ODR-PAP-007](../decisions/ODR-PAP-007-pap-verifier-packaging.md) is updated to **met** by the same change as
this record. What remains outside T1: the F-A RFC gap, the F-C′ diagnostic surface, and the A8
`subjectDigests` amendment. None of them blocks the acceptance this record grants.
