/**
 * `bun pipeline/run-verifier.ts <pap args…>` — run the **released** verifier.
 *
 * This is the one place the pipeline executes a verifier, so every run goes
 * through the same identity check: `resolveVerifierRelease` verifies the published
 * checksum of the pinned tarball and reads `implementationDigest` back from the
 * running binary, then this process hands its argv to the released entry point
 * and exits with **its** exit code.
 *
 * Contract (why this is a thin pass-through and nothing more):
 *   - stdout and stderr are not touched — a caller redirects them and expects the
 *     verifier's JCS report and RFC §9 text on the streams the verifier chose;
 *   - the exit code is the verifier's (`0/1/2/3/4`, `64/70/74`), not this
 *     wrapper's, so a caller can gate on it exactly as before;
 *   - a resolution failure is its own condition (exit 70, internal): the pinned
 *     artifact is missing, corrupt or is not the one the pin names. That is a
 *     broken environment, not a verdict, and it must never look like `PASS`.
 */

import { spawnSync } from "node:child_process";
import { resolveVerifierRelease } from "./verifier-release.js";

function main(): number {
  let entry: string;
  try {
    entry = resolveVerifierRelease().entry;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`pap: pap.internal.error: ${message}\n`);
    return 70;
  }

  // `stdio: "inherit"` rather than capturing and re-writing the streams: this
  // wrapper does not inspect the output, and capturing would put a buffer limit
  // between a report and its consumer (Node's default `maxBuffer` is 1 MiB, and a
  // limit-stopped or extended-corpus report can exceed it, turning an ENOBUFS into
  // a failed run for no reason). Inheriting also keeps the bytes and their
  // encoding exactly as the verifier wrote them.
  const result = spawnSync(process.execPath, [entry, ...process.argv.slice(2)], {
    stdio: "inherit",
    timeout: 600_000,
  });
  if (result.error !== undefined) {
    process.stderr.write(`pap: pap.internal.error: ${result.error.message}\n`);
    return 70;
  }
  // `status` is null when a signal terminated the child; RFC §9 has no code for
  // that, and swallowing it into 0 would turn a killed run into a silent pass.
  return result.status ?? 70;
}

process.exitCode = main();
