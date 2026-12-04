# Vendored PAP v0.1 schemas

These ten JSON Schemas are a **verbatim copy** of the normative Appendix A–D
schemas of the Portable Assurance Package v0.1 RFC, taken from the published
verifier package rather than read from it at runtime.

## Why a copy

`pipeline/gate.ts` and `pipeline/independent.ts` validate verifier reports
against the normative schemas. Reading them from the verifier's own directory
(`pap/schemas/`, until the split; then the `pap-verifier` repository or its npm
package) would couple this repository's acceptance gate to another project's
checkout or installed version:

- the gate would stop working offline without a checkout of `pap-verifier`;
- an npm upgrade of the verifier could silently change what the gate accepts.

A vendored copy keeps the gate self-contained and pinned. The contract it
enforces is the RFC, not the reference implementation, which is why the schemas
are data here and were never imported as code.

## Provenance

Copied 2026-12-04 from `@agent-federation/pap-verifier@0.1.0`, the first release
of the split-out verifier (GitHub release `pap-v0.1.0`, npm package
`@agent-federation/pap-verifier`), from its `schemas/` directory.

At the time of copying the bytes were identical to `contract-builder`'s
`pap/schemas/` (also part of the same release lineage), so the copy changes no
behaviour: this pull request only moves where the gate reads them from.

## Updating this copy

The schemas are normative RFC text. They change when the RFC changes, not when
the verifier implementation changes. Treat a diff here as a **contract change**:

1. Confirm the change is a real Appendix A–D revision, with the RFC clause and
   the decision record that authorises it.
2. Copy the bytes from the released verifier package, never hand-edit them.
3. Run `bun run pipeline:test` and `bun run gate:core000` against a known report;
   a schema change that narrows or widens acceptance is a behaviour change and
   needs its own review.

Do not reformat these files. They are canonical JSON authored by the RFC; the
formatter is disabled for this directory in `biome.json`.

## Relationship to the retiring `pap/` tree

Issue #349 tracks retiring `pap/` from this repository (ODR-PAP-007 §6.6). This
copy is step 1 of that retirement and does not depend on it: the gate stops
depending on `pap/schemas/` now, so removing the directory later cannot break it.
