/**
 * The pinned PAP verifier release this repository consumes, as data.
 *
 * ODR-PAP-007 §6.5 asks C6 and the Gate-3 comparison to point at the **released
 * artifact** — its checksum and `implementationDigest` — rather than at a
 * repository checkout. This file is that pointer; `pipeline/verifier-release.ts`
 * is what turns it into a runnable entry point and refuses to proceed when the
 * bytes or the digest disagree.
 *
 * Three independent facts are pinned, and none is a restatement of another:
 *
 *   - `tarballSha256` — the SHA-256 of the exact `.tgz` this repository installs.
 *     GitHub Releases publishes the same figure in `SHA256SUMS`, and the npm
 *     registry serves the same file (verified 2026-12-04: both
 *     `adbf3a17…fdf36`). The artifact is therefore checkable offline against a
 *     published checksum, which is what RFC §9.1.1 demands.
 *   - `implementationDigest` — the value the released build baked into itself and
 *     reports through `pap --version`. A tarball that matches the checksum but
 *     reports another digest is not the artifact this file describes.
 *   - `version` / `releaseTag` — the `pap-vX.Y.Z` release these bytes came from.
 *
 * The checksum and the digest are not the same fact twice: the checksum covers
 * the bytes transported, the digest covers the closure the build hashed. A
 * corrupt download breaks the first; a build substituted before packaging breaks
 * neither, which is why the release is attested per RFC §9.1 and why the digest
 * is read back from the running artifact rather than trusted from this file.
 */

/** One pinned release, as published under `pap-vX.Y.Z` in `agent-federation/pap-verifier`. */
export interface VerifierRelease {
  /** npm package name; the release publishes the tarball under this name. */
  readonly packageName: string;
  /** Package version; the release tag is `pap-v<version>`. */
  readonly version: string;
  /** SHA-256 of the published `.tgz`, as hex. */
  readonly tarballSha256: string;
  /** The `implementationDigest` the released build reports. */
  readonly implementationDigest: string;
  /** The release tag the checksum and digest were recorded from. */
  readonly releaseTag: string;
  /** Stable URL of the release, where `SHA256SUMS` is published. */
  readonly releaseUrl: string;
  /** The decision that made this release the pin. */
  readonly pinnedBy: string;
}

/**
 * The first public release of the split-out verifier.
 *
 * Update rule: bumping this pin re-points every gate, batch and test at new
 * bytes. That is a contract-side change — the report schema, the exit codes and
 * the verdicts the gate accepts can all move with it — so it lands with the
 * release that justifies it, with the checksum taken from that release's
 * `SHA256SUMS` and never from a local build.
 */
export const VERIFIER_RELEASE: VerifierRelease = {
  packageName: "@agent-federation/pap-verifier",
  version: "0.1.0",
  tarballSha256: "adbf3a17bf93bc115b0a1e1b980f225f5125d3792533488458161566ee7fdf36",
  implementationDigest: "sha256:a27a2f50ed331aede49e5f282cd2baa30ff5ebc5c6583a07c60ac81632cb556b",
  releaseTag: "pap-v0.1.0",
  releaseUrl: "https://github.com/agent-federation/pap-verifier/releases/tag/pap-v0.1.0",
  pinnedBy: "ODR-PAP-010 §3 item 4 (re-point C6/Gate-3 at the released artifact)",
};
