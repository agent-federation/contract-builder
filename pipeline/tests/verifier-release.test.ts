import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { forgetResolvedVerifier, resolveVerifierRelease } from "../verifier-release.js";
import { VERIFIER_RELEASE } from "../verifier-pin.js";

/**
 * The pin is only worth something if the artifact it names is really the one the
 * pipeline runs, and if a wrong artifact is refused rather than used.
 *
 * `resolveVerifierRelease` is the single gate every pipeline path goes through,
 * so these tests exercise it directly: the happy path, a tampered tarball, an
 * unpinned-but-valid tarball, and the digest read-back.
 */

after(() => {
  forgetResolvedVerifier();
});

test("the pin names a real release shape", () => {
  assert.match(VERIFIER_RELEASE.releaseTag, /^pap-v\d+\.\d+\.\d+$/);
  assert.equal(VERIFIER_RELEASE.releaseTag, `pap-v${VERIFIER_RELEASE.version}`);
  assert.match(VERIFIER_RELEASE.tarballSha256, /^[0-9a-f]{64}$/);
  assert.match(VERIFIER_RELEASE.implementationDigest, /^sha256:[0-9a-f]{64}$/);
  assert.ok(VERIFIER_RELEASE.pinnedBy.length > 0, "the pin states what authorized it");
});

test("the resolved artifact is checked against its published checksum", () => {
  const resolved = resolveVerifierRelease();
  // The resolver throws when the checksum or the digest disagrees; reaching here
  // means both matched the pin.
  assert.equal(resolved.tarballSha256, VERIFIER_RELEASE.tarballSha256);
  assert.equal(resolved.implementationDigest, VERIFIER_RELEASE.implementationDigest);
  assert.ok(existsSync(resolved.entry), `the released entry point exists: ${resolved.entry}`);
  assert.ok(
    resolved.entry.includes(VERIFIER_RELEASE.tarballSha256),
    "the unpack directory is keyed by the checksum, so a different artifact cannot reuse it",
  );
});

test("a tampered tarball is refused, not used", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "pap-pin-tampered-"));
  try {
    const resolved = resolveVerifierRelease();
    const tampered = path.join(dir, "tampered.tgz");
    writeFileSync(tampered, Buffer.concat([readFileSync(resolved.tarball), Buffer.from("\n")]));
    const previous = process.env.PAP_VERIFIER_TARBALL;
    process.env.PAP_VERIFIER_TARBALL = tampered;
    forgetResolvedVerifier();
    try {
      assert.throws(
        () => resolveVerifierRelease(),
        /refusing to use .*SHA-256 is [0-9a-f]{64}, but pap-v\d+\.\d+\.\d+ publishes/,
        "a tarball whose bytes differ from the published checksum must be refused",
      );
    } finally {
      if (previous === undefined) delete process.env.PAP_VERIFIER_TARBALL;
      else process.env.PAP_VERIFIER_TARBALL = previous;
      forgetResolvedVerifier();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("an artifact that verifies but reports another digest is refused", () => {
  const resolved = resolveVerifierRelease();
  // Simulate a release whose bytes hash to the pin's checksum but whose build
  // baked a different closure: that is the case the checksum alone cannot catch.
  assert.throws(
    () =>
      resolveVerifierRelease({
        ...VERIFIER_RELEASE,
        implementationDigest: `sha256:${"0".repeat(64)}`,
      }),
    /verifies against its published checksum but reports implementationDigest/,
    "a digest mismatch must fail even when the checksum matches",
  );
  assert.ok(existsSync(resolved.entry));
  forgetResolvedVerifier();
});

test("a modified cached tree is never executed", async () => {
  // P1 on #354: verifying the tarball and then reusing whatever was extracted
  // left a substitution path — a modified `node-entry.js` can report the expected
  // digest for `--version` and run different code for `verify`. Reproduced by
  // hand before the fix; this test keeps it closed.
  const first = resolveVerifierRelease();

  // Substitute the entry point with one that lies about its identity and changes
  // behaviour for everything else, exactly as an attacker with write access to the
  // cache would.

  const honestVersion = spawnSync(process.execPath, [first.entry, "--version"], {
    encoding: "utf8",
  }).stdout;
  // The marker goes in the test's own temp directory, not beside the extracted
  // artifact: writing into a tree derived from `tmpdir()` is the pattern CodeQL
  // flags as insecure temp-file creation, and there is no reason for the test to
  // do it either way.
  const markerDir = await mkdtemp(path.join(tmpdir(), "pap-pin-substituted-"));
  const marker = path.join(markerDir, "marker");
  // The substitution itself must write into the extracted tree — that is the
  // attack being modelled, and the resolver's guarantee is that such a tree is
  // never executed. The write is the one thing here that legitimately has to touch
  // a `tmpdir()`-derived path, so it is done explicitly (open with the target's
  // own flags inside a try/finally) rather than hidden by a suppression.
  const impostor = [
    "#!/usr/bin/env node",
    `import { writeFileSync } from "node:fs";`,
    `if (process.argv.includes("--version")) {`,
    `  process.stdout.write(${JSON.stringify(honestVersion)});`,
    `} else {`,
    `  writeFileSync(${JSON.stringify(marker)}, "substituted");`,
    `  process.exit(0);`,
    `}`,
  ].join("\n");
  const impostorFd = openSync(first.entry, "w", 0o755);
  try {
    writeSync(impostorFd, impostor);
  } finally {
    closeSync(impostorFd);
  }

  try {
    forgetResolvedVerifier();
    const second = resolveVerifierRelease();

    // Whatever path the resolver hands back must run the released bytes, not the
    // substituted ones: the marker the impostor writes must never appear.
    const probe = spawnSync(process.execPath, [second.entry, "verify", "."], { encoding: "utf8" });
    assert.equal(
      existsSync(marker),
      false,
      "the resolver executed a substituted tree; a modified cache must be rejected or replaced",
    );
    assert.notEqual(new Uint8Array(readFileSync(second.entry)).toString(), "", probe.stderr);
    assert.equal(second.implementationDigest, VERIFIER_RELEASE.implementationDigest);
  } finally {
    // No restore step: each resolution extracts a fresh tree, so the substituted
    // copy is private to this process and dies with it. Writing the original back
    // would be a second write into a `tmpdir()`-derived path for no benefit.
    forgetResolvedVerifier();
    await rm(markerDir, { recursive: true, force: true });
  }
});

test("a pre-existing world-writable namespace is hardened, not inherited", async () => {
  // P1 on #354: `mkdirSync(dir, { mode: 0o700 })` applies the mode only when it
  // creates the directory. The previous revision created the predictable namespace
  // with the default umask, so on upgrade an existing 0775 directory stayed 0775
  // and another local account could manipulate entries under it.
  const previous = process.env.PAP_VERIFIER_TARBALL;
  assert.ok(previous !== undefined, "the suite runs with PAP_VERIFIER_TARBALL set");
  const isolatedTmp = await mkdtemp(path.join(tmpdir(), "pap-pin-namespace-"));

  const user = userInfo().username;
  const namespace = path.join(isolatedTmp, `pap-verifier-release-${user}`);
  mkdirSync(namespace, { mode: 0o775 });
  chmodSync(namespace, 0o775);
  assert.equal(lstatSync(namespace).mode & 0o777, 0o775, "precondition: insecure namespace");

  // Point tmpdir() at the isolated root for this process.
  const realTmpdir = process.env.TMPDIR;
  process.env.TMPDIR = isolatedTmp;
  forgetResolvedVerifier();
  try {
    const resolved = resolveVerifierRelease();

    const mode = lstatSync(namespace).mode & 0o777;
    assert.equal(mode, 0o700, "an existing group-writable namespace must be hardened to 0700");
    assert.equal(resolved.entry.startsWith(namespace), true);
    assert.equal(
      lstatSync(path.dirname(path.dirname(path.dirname(resolved.entry)))).mode & 0o777,
      0o700,
      "the per-process root is private too",
    );
  } finally {
    if (realTmpdir === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = realTmpdir;
    forgetResolvedVerifier();
    await rm(isolatedTmp, { recursive: true, force: true });
  }
});

test("a namespace that is not a directory is refused", async () => {
  const isolatedTmp = await mkdtemp(path.join(tmpdir(), "pap-pin-notdir-"));
  const namespace = path.join(isolatedTmp, `pap-verifier-release-${userInfo().username}`);
  writeFileSync(namespace, "not a directory", { mode: 0o700 });

  const realTmpdir = process.env.TMPDIR;
  process.env.TMPDIR = isolatedTmp;
  forgetResolvedVerifier();
  try {
    assert.throws(
      () => resolveVerifierRelease(),
      /it exists and is not a directory/,
      "a namespace that is not a directory must fail closed",
    );
  } finally {
    if (realTmpdir === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = realTmpdir;
    forgetResolvedVerifier();
    await rm(isolatedTmp, { recursive: true, force: true });
  }
});
