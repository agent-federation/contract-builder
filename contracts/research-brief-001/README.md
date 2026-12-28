# RESEARCH-BRIEF-001

Deterministic research and cross-federation interoperability brief contract for
`agent-federation`. This directory is a contract record: it holds the schema,
its registration and its fixtures under the repository's `contracts/<project>`
idiom. It is not a Contract Builder engine project (nothing here is built by
`spec/build.ts`).

## Files

| File | Purpose |
| --- | --- |
| `contract.json` | Registration: contract id/version and the schema `$id` and path. |
| `research-brief-001.schema.json` | JSON Schema draft 2020-12 for `RESEARCH-BRIEF-001`. |
| `fixtures/valid-brief.json` | Valid example covering every required field. |
| `fixtures/invalid-commit-sha.json` | Fails only at `/target/commit_sha` (short SHA). |
| `fixtures/invalid-missing-boundary-check.json` | Fails only at `/boundary_check/local_policy_is_contextual`. |
| `fixtures/invalid-verdict-decision.json` | Fails only at `/verdict/decision`. |
| `fixtures/invalid-artifact-missing-lines.json` | Fails only at `/provenance/artifacts/0/lines`. |

## Placement and registration

The schema lives with the contract under `contracts/research-brief-001/`, which
matches the `contracts/<project>` idiom used for the repository's declared
contract records. It is deliberately **not** under `pap/schemas/`: those files
are the vendored normative PAP v0.1 Appendix A–D schemas, and the `pap/` tree is
the transitional verifier copy (see
[ODR-PAP-010](../../docs/decisions/ODR-PAP-010-t3-split-and-release-authorization.md)),
not a home for unrelated contracts.

Registration follows the repository's schema pattern: `contract.json` names the
contract version, schema `$id` and path; the packer compiles that schema with Ajv
2020-12, and `pipeline/tests/research-brief.test.ts` asserts the `$id` is
registered and that every fixture validates or fails with its expected schema
path. The release version-domain check reads `contract_version` from this
registration because the directory is a non-engine contract record under
`contracts/`.

## Packer and offline verification

```bash
bun run pack:research001 --brief <FILE> --out <DIR> [--force]
bun run pap -- verify <DIR>
```

The packer validates the brief against the schema before creating or changing
the output directory. An invalid brief exits non-zero with the failing schema
path(s) in the message and writes nothing. It writes only under the requested
output directory, refuses an output directory inside the checkout (like
`pack:core000`), and refuses a non-empty output directory unless `--force` is
given. No network request and no external artifact fetch is performed.

A valid brief produces a minimal deterministic PAP v0.1 package: the exact brief
bytes are `artifacts/research-brief-001.json`, and the manifest requires only
`pap.check.digest-integrity/1`. The producer does not claim source-quote or
relation checks for external files it cannot read offline
(`bun pap/src/cli.ts verify <DIR>` is expected to print `VERDICT: PASS` and exit
0).

A passing PAP result proves only that the packaged bytes are structurally valid
and intact. It is not adoption: changing `compat-spec.json` or an architecture
registry remains an explicit owner decision, and this packer or its verifier
result never performs such a change.
