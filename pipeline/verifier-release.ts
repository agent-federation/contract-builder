import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VERIFIER_RELEASE, type VerifierRelease } from "./verifier-pin.js";

/**
 * Resolve the pinned verifier release to a runnable entry point — or fail.
 *
 * The repository no longer owns the verifier's implementation; it consumes the
 * published artifact. That makes "which bytes did the gate actually run" a
 * question worth being able to answer, so this module answers it with the
 * artifact itself rather than a path:
 *
 *   1. the `.tgz` is taken from a local cache or from an explicitly supplied
 *      copy (`PAP_VERIFIER_TARBALL`), and is **never** silently fetched from the
 *      network by a test;
 *   2. its SHA-256 must equal the pinned `tarballSha256` — the same figure the
 *      release publishes in `SHA256SUMS`;
 *   3. it is unpacked into a directory named after that checksum, so a stale or
 *      different artifact cannot be mistaken for the pinned one;
 *   4. the unpacked entry point must report the pinned `implementationDigest`.
 *
 * Any failure is an error with the reason, not a fallback to a checkout: falling
 * back would make the evidence ambiguous about which verifier produced it, which
 * is the one thing ODR-PAP-007 §6.5 exists to fix.
 */

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Environment override for CI or a maintainer holding the release asset locally. */
const TARBALL_ENV = "PAP_VERIFIER_TARBALL";

export interface ResolvedVerifier {
  /** Absolute path to the released `dist/node-entry.js`. */
  readonly entry: string;
  /** Absolute path to the tarball the entry was unpacked from. */
  readonly tarball: string;
  /** The verified SHA-256 of that tarball (hex), equal to `tarballSha256`. */
  readonly tarballSha256: string;
  /** `implementationDigest` read back from the running artifact. */
  readonly implementationDigest: string;
  readonly release: VerifierRelease;
}

let cached: ResolvedVerifier | undefined;

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Default cache location: outside the checkout, keyed by the pinned checksum. */
function releaseCacheRoot(release: VerifierRelease): string {
  // Namespaced per user: a single shared `/tmp/pap-verifier-release` collides with
  // another account's copy and fails with EACCES on a first run in a multi-user
  // environment. The checksum-named leaf still identifies the artifact.
  return path.join(
    tmpdir(),
    `pap-verifier-release-${currentUser()}`,
    `${release.releaseTag}-${release.tarballSha256}`,
  );
}

/** Best-effort user name for the cache namespace; never throws. */
function currentUser(): string {
  try {
    return userInfo().username;
  } catch {
    return process.env.USER ?? process.env.USERNAME ?? "default";
  }
}

function candidateTarballs(release: VerifierRelease): string[] {
  const fromEnv = process.env[TARBALL_ENV];
  const candidates = [
    ...(fromEnv === undefined || fromEnv.length === 0 ? [] : [path.resolve(fromEnv)]),
    path.join(REPO_ROOT, ".agents", "pap-verifier-release", `${release.releaseTag}.tgz`),
    path.join(releaseCacheRoot(release), `${release.releaseTag}.tgz`),
  ];
  return candidates;
}

/** The first candidate that exists, or an error naming what was looked for. */
function findTarball(release: VerifierRelease): string {
  const candidates = candidateTarballs(release);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    [
      `the pinned PAP verifier release ${release.releaseTag} is not available locally.`,
      `Looked for the tarball at:`,
      ...candidates.map((candidate) => `  - ${candidate}`),
      ``,
      `Obtain it offline and point ${TARBALL_ENV} at it, or place it at the second path above:`,
      `  gh release download ${release.releaseTag} --repo agent-federation/pap-verifier \\`,
      `    --pattern "agent-federation-pap-verifier-${release.version}.tgz" --dir <dir>`,
      `and check it against ${release.releaseUrl} SHA256SUMS:`,
      `  ${release.tarballSha256}`,
      ``,
      `This is deliberately not fetched at test time: a run must not depend on the network,`,
      `and a run must know exactly which bytes it used.`,
    ].join("\n"),
  );
}

function verifyTarball(tarball: string, release: VerifierRelease): string {
  const actual = sha256Hex(new Uint8Array(readFileSync(tarball)));
  if (actual !== release.tarballSha256) {
    throw new Error(
      `refusing to use ${tarball}: SHA-256 is ${actual}, but ${release.releaseTag} ` +
        `publishes ${release.tarballSha256} in its SHA256SUMS. ` +
        `This is not the released artifact, and the gate must not run it.`,
    );
  }
  return actual;
}

/** Unpack with the platform `tar`; the tarball's layout is the published one. */
function extract(tarball: string, into: string): void {
  mkdirSync(into, { recursive: true });
  const result = spawnSync("tar", ["-xzf", tarball, "-C", into], {
    encoding: "utf8",
    timeout: 120_000,
  });
  if (result.status !== 0) {
    throw new Error(
      `cannot unpack ${tarball}: ${result.stderr || result.error?.message || "tar failed"}`,
    );
  }
}

/** Read the pinned `implementationDigest` back from the unpacked artifact. */
function readImplementationDigest(entry: string): string {
  const result = spawnSync(process.execPath, [entry, "--version"], {
    encoding: "utf8",
    timeout: 60_000,
  });
  if (result.status !== 0) {
    // `stderr` is empty when the process never started (timeout, ENOENT, signal);
    // without the fallback the message would read "undefined" and hide the cause.
    const detail = result.stderr || result.error?.message || "no stderr (the process did not run)";
    throw new Error(`the released verifier cannot report its version: ${detail}`);
  }
  const match = /^implementationDigest: (sha256:[0-9a-f]{64})$/m.exec(result.stdout);
  if (match === null) {
    throw new Error(`the released verifier printed no implementationDigest:\n${result.stdout}`);
  }
  return match[1] as string;
}

/**
 * Unpack a verified tarball into a fresh private directory this process owns.
 *
 * A shared, checksum-named cache directory was the first design and it was
 * wrong: reusing it whenever `package/dist/node-entry.js` existed meant trusting
 * whatever was on disk. The checksum names the *tarball*, not the extracted tree,
 * and the digest read-back asks the cached executable to describe itself — a
 * substituted `node-entry.js` can answer `--version` with the expected digest and
 * still run different code for `verify`. Reproduced before this change: a second
 * resolution accepted the modified tree and executed it.
 *
 * So the pipeline never executes a previously extracted tree. Each resolution
 * unpacks the checksum-verified tarball into a directory named for this process,
 * replaces any leftover from a crashed run of the same pid, and returns that path.
 * The tarball is verified on every resolution as well, so the bytes executed are
 * the bytes the pin names, every time.
 */
/** Make an extracted tree owner-only: 0700 directories, 0600 files. */
function tighten(dir: string): void {
  chmodSync(dir, 0o700);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      tighten(full);
    } else if (entry.isFile()) {
      chmodSync(full, 0o600);
    }
  }
}

/**
 * Create the per-user namespace, or harden an existing one, and prove the result.
 *
 * `mkdirSync(dir, { mode })` applies its mode only when it *creates* the
 * directory; an existing directory keeps whatever permissions it has. That is not
 * a detail — an earlier revision of this module created this predictable path with
 * the default umask (`0775`), so on upgrade the new call succeeds and leaves the
 * old group-writable namespace in place. A writable parent lets another local
 * account add, replace or remove entries under it while extraction runs, which
 * defeats the point of tightening the tree inside.
 *
 * So the directory is inspected rather than assumed: `lstat` (no symlink
 * following — a symlinked namespace could point anywhere), the owner must be this
 * uid, it must be a directory, and the mode is set to `0700` even when it already
 * existed. Every condition that cannot be met fails closed: an environment where
 * another account owns or can reach the extraction path is not one to run a
 * verifier in.
 */
function ensurePrivateNamespace(namespace: string): void {
  let created = true;
  try {
    mkdirSync(namespace, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    created = false;
  }

  const stat = lstatSync(namespace);
  if (!stat.isDirectory()) {
    throw new Error(
      `refusing to use ${namespace}: it exists and is not a directory (mode ${(stat.mode & 0o777).toString(8)})`,
    );
  }
  if (stat.uid !== process.getuid?.()) {
    throw new Error(
      `refusing to use ${namespace}: it is owned by uid ${stat.uid}, not ${process.getuid?.()}. ` +
        `The verifier only runs from a directory this account controls.`,
    );
  }
  if (!created || (stat.mode & 0o777) !== 0o700) {
    // Existing (possibly group-writable) or freshly created under a permissive
    // umask: set it explicitly and do not trust the call to have done so.
    chmodSync(namespace, 0o700);
  }
  const mode = lstatSync(namespace).mode & 0o777;
  if (mode !== 0o700) {
    throw new Error(
      `refusing to use ${namespace}: mode is ${mode.toString(8)} after hardening, expected 700`,
    );
  }
}

function extractFresh(tarball: string, release: VerifierRelease): string {
  // 0700 on the namespace directory and on each extraction root: only this user
  // may read or write what gets executed. Without it `mkdir` produces
  // `0777 & ~umask` (0755/0775), the default umask leaks the tree to other local
  // accounts, and any of them could rewrite the entry point between extraction and
  // execution — the substitution the P1 fix exists to prevent, reached by a
  // different door. This is the "insecure temporary file" condition CodeQL reports.
  const namespace = path.join(tmpdir(), `pap-verifier-release-${currentUser()}`);
  const root = path.join(
    namespace,
    `${release.releaseTag}-${release.tarballSha256}.pid-${process.pid}`,
  );
  ensurePrivateNamespace(namespace);
  // A previous run of this pid (or a recycled pid) may have left a tree behind;
  // remove it so what is executed is always freshly extracted from the tarball.
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });

  const staging = `${root}.tmp-${Math.random().toString(36).slice(2, 10)}`;
  try {
    extract(tarball, staging);
    // `tar -x` recreates the archive's own modes (0775 dirs, 0644 files). The 0700
    // root above already makes the tree unreachable for other local accounts, but
    // the modes should say so themselves rather than rely on a parent's permission
    // — a tree that is group-writable while its parent is closed is one chmod away
    // from being exposed.
    tighten(staging);
    const entry = path.join(staging, "package", "dist", "node-entry.js");
    if (!existsSync(entry)) {
      throw new Error(`${tarball} does not contain package/dist/node-entry.js`);
    }
    renameSync(staging, root);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  // The tree is private to this process for the life of the process.
  process.once("exit", () => rmSync(root, { recursive: true, force: true }));
  return path.join(root, "package", "dist", "node-entry.js");
}

/**
 * Resolve, verify, and return the runnable entry point.
 *
 * The in-process memo is keyed by pin identity and is only ever populated after
 * the tarball has been checksum-verified and freshly unpacked in this process, so
 * it cannot carry an artifact forward from an earlier, different pin. It exists to
 * avoid a second extraction when one process resolves the same pin twice, not to
 * avoid verification: a cached `ResolvedVerifier` for a different pin is never used.
 */
export function resolveVerifierRelease(
  release: VerifierRelease = VERIFIER_RELEASE,
): ResolvedVerifier {
  // The cache is keyed by the pin it was resolved for. Keying on "something is
  // cached" instead would let a call with a different pin — a digest read-back
  // check, or a future version bump — silently receive the earlier artifact's
  // result, which is precisely the substitution this module exists to catch.
  if (cached !== undefined && cached.release === release) return cached;

  // The tarball is found and verified on every resolution, not once: the in-process
  // cache below is keyed by pin identity only, and a verified checksum is what
  // makes reusing a `ResolvedVerifier` legitimate.
  const tarball = findTarball(release);
  const tarballSha256 = verifyTarball(tarball, release);
  const entry = extractFresh(tarball, release);

  const implementationDigest = readImplementationDigest(entry);
  if (implementationDigest !== release.implementationDigest) {
    throw new Error(
      `the artifact at ${tarball} verifies against its published checksum but reports ` +
        `implementationDigest ${implementationDigest}, not the pinned ` +
        `${release.implementationDigest}. The release and this pin disagree; ` +
        `resolve that before trusting any evidence it produces.`,
    );
  }

  cached = { entry, tarball, tarballSha256, implementationDigest, release };
  return cached;
}

/** Test seam: forget the cached resolution so a failure path can be exercised. */
export function forgetResolvedVerifier(): void {
  cached = undefined;
}
