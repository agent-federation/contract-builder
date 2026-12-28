import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { artifactDigest, canonicalJson } from "../mapping.js";
import {
  loadResearchBriefSchema,
  readResearchBriefRegistration,
  REPO_ROOT,
  RESEARCH_BRIEF_ARTIFACT_PATH,
  RESEARCH_BRIEF_CONTRACT_DIR,
  RESEARCH_BRIEF_PACKAGE_ID,
} from "../pack-research.js";

const FIXTURE_DIR = path.join(RESEARCH_BRIEF_CONTRACT_DIR, "fixtures");
const VALID_BRIEF = path.join(FIXTURE_DIR, "valid-brief.json");
const FIXED_NOW = "2026-11-06T00:00:00Z";

const INVALID_FIXTURES = [
  { file: "invalid-commit-sha.json", expectedPath: "/target/commit_sha" },
  {
    file: "invalid-missing-boundary-check.json",
    expectedPath: "/boundary_check/local_policy_is_contextual",
  },
  { file: "invalid-verdict-decision.json", expectedPath: "/verdict/decision" },
  {
    file: "invalid-artifact-missing-lines.json",
    expectedPath: "/provenance/artifacts/0/lines",
  },
] as const;

interface SpawnResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

function run(args: readonly string[]): SpawnResult {
  const result = spawnSync(process.execPath, [...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 120_000,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

async function readJson(file: string): Promise<Record<string, any>> {
  return JSON.parse(await readFile(file, "utf8")) as Record<string, any>;
}

async function listFiles(dir: string, prefix = ""): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(path.join(dir, prefix), { withFileTypes: true })) {
    const relative = prefix.length === 0 ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...(await listFiles(dir, relative)));
    } else {
      files.push(relative);
    }
  }
  return files.sort();
}

test("RESEARCH-BRIEF-001 schema is registered and its fixtures fail for exactly one reason", async () => {
  const registration = await readResearchBriefRegistration();
  assert.equal(registration.contract_id, "RESEARCH-BRIEF-001");
  assert.equal(registration.contract_version, "0.1.0");
  const loaded = await loadResearchBriefSchema();
  assert.equal(loaded.schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(loaded.schema.$id, registration.schema.id);
  assert.equal(loaded.schema.title, "RESEARCH-BRIEF-001");

  const valid = await readJson(VALID_BRIEF);
  assert.deepEqual(loaded.validate(valid), [], "the valid fixture must satisfy the schema");

  for (const { file, expectedPath } of INVALID_FIXTURES) {
    const invalid = await readJson(path.join(FIXTURE_DIR, file));
    const errors = loaded.validate(invalid);
    assert.equal(
      errors.length,
      1,
      `${file} must fail for exactly one reason: ${errors.join("; ")}`,
    );
    assert.ok(
      (errors[0] ?? "").startsWith(`${expectedPath}:`),
      `${file} error must name ${expectedPath}: ${errors[0] ?? ""}`,
    );
  }

  const conditional = structuredClone(valid);
  delete conditional.provenance.blind_snapshot_sha256;
  const conditionalErrors = loaded.validate(conditional);
  assert.ok(
    conditionalErrors.some((error) => error.startsWith("/provenance/blind_snapshot_sha256:")),
    `a blind run must require blind_snapshot_sha256: ${conditionalErrors.join("; ")}`,
  );
});

test("pack:research001 emits a deterministic PAP bundle that verifies offline", async () => {
  const tempRoot = await mkdtemp(path.join(tmpdir(), "research-brief-pack-"));
  const first = path.join(tempRoot, "first");
  const second = path.join(tempRoot, "second");
  try {
    for (const outDir of [first, second]) {
      const packed = run(["run", "pack:research001", "--brief", VALID_BRIEF, "--out", outDir]);
      assert.equal(packed.status, 0, packed.stderr);
      assert.match(packed.stdout, /Packed RESEARCH-BRIEF-001 PAP package/);
    }

    assert.deepEqual(await listFiles(first), [
      "artifacts/research-brief-001.json",
      "assurance-package.json",
    ]);
    for (const file of await listFiles(first)) {
      assert.deepEqual(
        new Uint8Array(await readFile(path.join(first, file))),
        new Uint8Array(await readFile(path.join(second, file))),
        `${file} must be byte-identical across runs`,
      );
    }

    const briefBytes = new Uint8Array(await readFile(VALID_BRIEF));
    assert.deepEqual(
      new Uint8Array(await readFile(path.join(first, RESEARCH_BRIEF_ARTIFACT_PATH))),
      briefBytes,
      "the package artifact must be the exact brief bytes",
    );
    const manifestText = await readFile(path.join(first, "assurance-package.json"), "utf8");
    const manifest = JSON.parse(manifestText) as Record<string, any>;
    assert.equal(manifestText, `${canonicalJson(manifest)}\n`);
    assert.equal(manifest.papVersion, "0.1");
    assert.equal(manifest.package.id, RESEARCH_BRIEF_PACKAGE_ID);
    assert.equal(manifest.package.producer.name, "contract-builder");
    assert.equal(
      manifest.package.producer.version,
      (await readJson(path.join(REPO_ROOT, "package.json"))).version,
    );
    assert.equal(manifest.artifacts.length, 1);
    assert.equal(manifest.artifacts[0].bytes, briefBytes.length);
    assert.equal(manifest.artifacts[0].digest, artifactDigest(briefBytes));
    assert.deepEqual(manifest.checkSpecs, [
      { id: "pap.check.digest-integrity/1", version: "1", required: true },
    ]);

    const verified = run([
      "pap/src/cli.ts",
      "verify",
      first,
      "--format",
      "json",
      "--now",
      FIXED_NOW,
    ]);
    assert.equal(verified.status, 0, verified.stderr);
    const report = JSON.parse(verified.stdout) as Record<string, any>;
    assert.equal(report.verdict, "PASS");
    assert.equal(report.coverage.full, true);
    assert.deepEqual(
      report.dimensions.checks.results.map((entry: { checkId: string; outcome: string }) => [
        entry.checkId,
        entry.outcome,
      ]),
      [["pap.check.digest-integrity/1", "PASS"]],
    );
    assert.deepEqual(
      report.diagnostics.filter((entry: { severity: string }) => entry.severity === "error"),
      [],
    );

    const textVerify = run(["pap/src/cli.ts", "verify", first]);
    assert.equal(textVerify.status, 0, textVerify.stderr);
    assert.match(textVerify.stdout, /VERDICT: PASS/);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("pack:research001 refuses invalid briefs before writing any bundle", async () => {
  const tempRoot = await mkdtemp(path.join(tmpdir(), "research-brief-invalid-"));
  try {
    for (const { file, expectedPath } of INVALID_FIXTURES) {
      const outDir = path.join(tempRoot, file);
      const packed = run([
        "run",
        "pack:research001",
        "--brief",
        path.join(FIXTURE_DIR, file),
        "--out",
        outDir,
      ]);
      assert.notEqual(packed.status, 0, `${file} must be refused`);
      assert.match(packed.stderr, /invalid RESEARCH-BRIEF-001/);
      assert.ok(
        packed.stderr.includes(expectedPath),
        `${file} error must include ${expectedPath}: ${packed.stderr}`,
      );
      await assert.rejects(access(outDir), `${file} must not create an output directory`);
    }

    const mutated = await readJson(VALID_BRIEF);
    mutated.target.commit_sha = "deadbeef";
    const mutatedPath = path.join(tempRoot, "mutated.json");
    await writeFile(mutatedPath, `${JSON.stringify(mutated, null, 2)}\n`);
    const mutatedOut = path.join(tempRoot, "mutated-bundle");
    const refused = run(["run", "pack:research001", "--brief", mutatedPath, "--out", mutatedOut]);
    assert.notEqual(refused.status, 0);
    assert.ok(refused.stderr.includes("/target/commit_sha"), refused.stderr);
    await assert.rejects(access(mutatedOut), "a mutated brief must not write any bundle");
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("pack:research001 never overwrites an existing bundle without --force", async () => {
  const tempRoot = await mkdtemp(path.join(tmpdir(), "research-brief-force-"));
  const outDir = path.join(tempRoot, "bundle");
  try {
    const first = run(["run", "pack:research001", "--brief", VALID_BRIEF, "--out", outDir]);
    assert.equal(first.status, 0, first.stderr);
    const before = await listFiles(outDir);
    const manifestBefore = await readFile(path.join(outDir, "assurance-package.json"));

    const refused = run(["run", "pack:research001", "--brief", VALID_BRIEF, "--out", outDir]);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /not empty/);
    assert.match(refused.stderr, /--force/);
    assert.deepEqual(await listFiles(outDir), before);
    assert.deepEqual(await readFile(path.join(outDir, "assurance-package.json")), manifestBefore);

    const foreignFile = path.join(outDir, "keep.txt");
    await writeFile(foreignFile, "do not delete\n");
    const refusedForeign = run([
      "run",
      "pack:research001",
      "--brief",
      VALID_BRIEF,
      "--out",
      outDir,
      "--force",
    ]);
    assert.notEqual(refusedForeign.status, 0);
    assert.match(refusedForeign.stderr, /unexpected entries not owned by this packer/);
    assert.equal(await readFile(foreignFile, "utf8"), "do not delete\n");
    assert.deepEqual(await readFile(path.join(outDir, "assurance-package.json")), manifestBefore);
    await rm(foreignFile);

    const replacement = await readJson(VALID_BRIEF);
    replacement.target.name = "replacement-agent-protocol";
    const replacementPath = path.join(tempRoot, "replacement.json");
    const replacementText = `${JSON.stringify(replacement, null, 2)}\n`;
    await writeFile(replacementPath, replacementText);
    const forced = run([
      "run",
      "pack:research001",
      "--brief",
      replacementPath,
      "--out",
      outDir,
      "--force",
    ]);
    assert.equal(forced.status, 0, forced.stderr);
    assert.deepEqual(await listFiles(outDir), [
      "artifacts/research-brief-001.json",
      "assurance-package.json",
    ]);
    assert.equal(
      await readFile(path.join(outDir, RESEARCH_BRIEF_ARTIFACT_PATH), "utf8"),
      replacementText,
      "--force must replace the packaged brief",
    );
    const verified = run([
      "pap/src/cli.ts",
      "verify",
      outDir,
      "--format",
      "json",
      "--now",
      FIXED_NOW,
    ]);
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal((JSON.parse(verified.stdout) as Record<string, any>).verdict, "PASS");

    const insideRepo = path.join(REPO_ROOT, "tmp-research-brief-bundle");
    const refusedInside = run([
      "run",
      "pack:research001",
      "--brief",
      VALID_BRIEF,
      "--out",
      insideRepo,
    ]);
    assert.notEqual(refusedInside.status, 0);
    assert.match(refusedInside.stderr, /inside the repository/);
    await assert.rejects(access(insideRepo));
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
