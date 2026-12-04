import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import {
  forgetResolvedVerifier,
  resolveVerifierRelease,
  stageTarball,
} from "../verifier-release.js";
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

test("staging copies the verified tarball for the CI artifact cache", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "pap-pin-stage-"));
  try {
    const staged = stageTarball(dir);
    assert.ok(existsSync(staged));
    assert.equal(
      readFileSync(staged).equals(readFileSync(resolveVerifierRelease().tarball)),
      true,
      "the staged copy is byte-identical to the verified artifact",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
    forgetResolvedVerifier();
  }
});
