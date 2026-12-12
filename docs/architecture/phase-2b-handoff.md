# Phase 2b handoff — independent implementations of the three required PAP checks

**Status:** planning and fixture material for [issue #333](https://github.com/agent-federation/contract-builder/issues/333). Delivery is handed to a fresh **blind-lab** session. This document is the brief for that session; nothing in the repository implements a check independently yet.
**Tracking:** T1 of [`ODR-PAP-007`](../decisions/ODR-PAP-007-pap-verifier-packaging.md); the comparison profile is [`ODR-PAP-009`](../decisions/ODR-PAP-009-phase-2b-conformance-profile.md); the case set is [`cases-phase2b.json`](https://github.com/agent-federation/pap-verifier/blob/main/fixtures/pap-v0.1/cases-phase2b.json).
**Handoff baseline:** `contract-builder` `5765c76` (2026-12-02).

## 1. What "Phase 2b" means here

RFC §14 defines implementation step 2b narrowly: the three required checks — **digest-integrity**,
**source-quote**, **relation-consistency** — with the unsigned-case exit condition. Gate 3 is
already PASSED for Phase 2a (walker, manifest schema, JCS, digests, report and exit codes; see
[`ODR-PAP-005`](../decisions/ODR-PAP-005-gate-3-closure-phase-2a.md)). Phase 2b is the second layer:
each of the three blind-lab implementations must **run the checks and report an outcome** for them,
so that the reference and the three implementations can be compared check by check.

Today the C6 batch records reference `PASS` and every independent implementation `UNSUPPORTED`
(exit 4) for all three checks ([`pipeline-evidence.md`](./pipeline-evidence.md) §4).
That is the state T1 exists to change.

## 2. Read from the repository, not from the reference

An implementation must be buildable from the normative text alone:

| Read | Why |
|---|---|
| RFC §8.1–§8.7 (`docs/architecture/portable-assurance-package-rfc.md`) | the check contract: input scope per check, procedure, outcome, witnesses, reproducibility |
| RFC §4.3.3, §7.2, §7.4, §7.5 | what an outcome means, how it reaches the verdict and coverage |
| RFC §5.2, Appendix E.2/E.6 | digest domains and framing — a digest is `H(domain, octets) = SHA-256(ASCII(domain) ‖ 0x00 ‖ octets)` |
| RFC Appendix D.1, D.2, D.5 and `pap/schemas/check-record.schema.json` | claim-file shapes and the check-record schema |
| RFC Appendix J.2–J.3 | the stable diagnostic codes a check may emit |
| [`ODR-PAP-009`](../decisions/ODR-PAP-009-phase-2b-conformance-profile.md) | what is compared, at what granularity, and the seven recorded ambiguities (A1–A7) |
| [`cases-phase2b.json`](https://github.com/agent-federation/pap-verifier/blob/main/fixtures/pap-v0.1/cases-phase2b.json) | the 17 case **inputs** only — `fixture` and `command`. The `expect` block is the harness owner's oracle: an implementation that reads it tunes to expected outcomes instead of implementing the check, so it is withheld from the implementation session and handed over only after the reports exist |

Do **not** port the reference implementation in `pap/src/`. The point of the exercise is a second
reading of the spec; that is also why the comparison is field by field and why the harness compares
the implementation's own determinism separately.

## 3. What each implementation must produce

For each case of the Phase 2b set, one **verification report** that is Appendix C valid and whose
`checks[]` carries one record per evaluated check (Appendix D.5), with:

- `checkId` / `checkVersion` as declared in the package's `checkSpecs`;
- `outcome` per RFC §7.2;
- `subjectDigests` and `scope` limited to what the check consumed (RFC §8.2's table);
- witness payloads per RFC §8.3 and ODR-PAP-009 §2.3;
- `checker` = the implementation's own identity (RFC §5.8), never the reference's.

The report is validated against `pap/schemas/verification-report.schema.json` and each record
against `pap/schemas/check-record.schema.json` before anything is compared. To run a case exactly as
the case set records it, use the verifier entry point `bun pap/src/cli.ts verify …` with the case's
`command` array; the reference source under `pap/src/` is still not a source to read (§2).

**Determinism.** Two runs of the same case must produce byte-identical reports after normalizing
`package.path` and `policy.path` (the same `--now`, the same package bytes). A difference is a
defect to fix, not a comparison result.

## 4. The harness on the contract-builder side

`pipeline/independent.ts` already builds the pinned implementations from their archives, runs every
verifier on one package and assembles a batch with a disagreement rule. Phase 2b adds the comparison
modes of ODR-PAP-009 §2.1 (`checkOutcomes`, `checkRecords`, `digests`) and the Phase 2b case set as
an input. That work is tracked in #333 and lands in this repository after the implementations exist;
the blind-lab session delivers the implementations and their case-set reports.

## 5. First-look deliverables from the blind-lab session

1. the three implementations, each able to run the 17 cases and emit the reports of §3;
2. a short record per implementation: how the RFC text was read, what was ambiguous, what the
   implementation chose for each §3 ambiguity of ODR-PAP-009;
3. the case-set reports, and a statement of any place where the implementation disagrees with the
   expected outcome and why — a disagreement is a finding, not a failure to hide;
4. what it could not implement from the RFC text alone.

## 6. Ground rules

- Do not read `pap/src/` while implementing; the reference is available only for the harness owner.
- Do not modify this repository from the blind-lab session; deliver files and reports, and the
  maintainer drives them into the comparison.
- Any `UNSUPPORTED` or `NOT_EVALUATED` outcome that survives into the final reports is reported as
  it is; T1 is not met for that check until it is evaluated.
- The three required checks only. Signature/Tier B (Phase 2c), limits (2d) and Gate 2 are out of
  scope for this handoff.