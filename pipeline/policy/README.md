# CORE-000 trust policy

`core000-trust-policy.json` is the operator-supplied PAP v0.1 trust policy that the C4
`pipeline` job gives to the released verifier. `pipeline/pinned-now.txt` is the single
pinned evaluation time (`--now`) used by the `pipeline` and `pipeline-independent` jobs;
the report and the acceptance decision never read the wall clock.

The policy is a routine annual renewal: its dates move, its semantics do not. Do not
re-edit `docs/architecture/pipeline-evidence.md` or `docs/architecture/phase-2b-evidence.md`
during a rotation — they are historical records bound to their own run commit, policy
and pinned time.

## Rotation procedure

1. Pick the rotation date in UTC (`YYYY-MM-DD`).
2. In `core000-trust-policy.json`, set:
   - `issuedAt` to `YYYY-MM-01T00:00:00Z` (first day of the rotation month);
   - `expiresAt` to the same month/day one year later, e.g. `YYYY-MM-01T00:00:00Z` with
     `YYYY` incremented.
   Keep `id` and every other field unchanged unless a separate decision changes policy
   semantics. Keep both timestamps in `YYYY-MM-DDTHH:MM:SSZ` form: the gate tests derive
   their boundary cases from the policy, and the window must be at least 365 days.
3. In `pipeline/pinned-now.txt`, set `--now` to `YYYY-MM-DDT00:00:00Z` (the rotation
   date). It must lie inside the new inclusive window; `pipeline/tests/gate.test.ts`
   enforces this.
4. Verify:

   ```bash
   bun install --frozen-lockfile
   bun test pipeline/tests
   bun run check:all
   bun run typecheck
   bun run lint
   bun run format:check
   bun run docs:links
   bun run coverage
   bun run coverage:check
   ```

   Tests that execute the released verifier need the pinned tarball locally, e.g.
   `gh release download pap-v0.1.0 --repo agent-federation/pap-verifier --pattern
   'agent-federation-pap-verifier-0.1.0.tgz'` and `PAP_VERIFIER_TARBALL=<path>` (the CI
   jobs set that variable).
5. Commit the policy, `pipeline/pinned-now.txt` and any doc update together and open the
   pull request. Both CI jobs (`pipeline` and `pipeline-independent`) must green, the gate
   must still return `ACCEPTED`, and evidence generation must still work.

If fresh evidence is wanted, generate it separately against the new policy and pinned
`--now` (`bun run pipeline:independent --out <dir>`) and commit it as its own change.
Never rewrite an old evidence record to match a new policy window.

Current pipeline tests read `pipeline/pinned-now.txt` and the policy window dynamically,
so a routine rotation changes only the two data files plus documentation; a policy
semantics change is not part of this procedure.
