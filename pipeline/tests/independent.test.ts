import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ARCHIVE_FETCH_MAX_ATTEMPTS,
  ARCHIVE_FETCH_MAX_DELAY_MS,
  type ArchiveFetch,
  archiveRetryDelayMs,
  assembleBatch,
  extractArchive,
  fetchArchive,
  type IndependentPin,
  INDEPENDENT_PINS,
  INDEPENDENT_PINS_PHASE2B,
  parseVerifierReport,
  REQUIRED_CHECKS,
  VERIFIER_ORDER,
  type VerifierExecution,
  type VerifierName,
} from "../independent.js";
import { renderEvidenceMarkdown } from "../evidence.js";
import {
  COMMIT,
  IDENTITY,
  MANIFEST_DIGEST,
  NOW,
  POLICY_ID,
  defaultExecutions,
  executionFor,
  optionsWith,
  replaceExecution,
  reportFor,
} from "./support.js";

test("a valid batch agrees on packageIdentity and records UNSUPPORTED as executed", () => {
  const { batch, problems } = assembleBatch(optionsWith(defaultExecutions()));
  assert.deepEqual(problems, []);
  assert.equal(batch.ok, true);
  assert.equal(batch.contractBuilderCommit, COMMIT);
  assert.equal(batch.pinnedNow, NOW);
  assert.equal(batch.package.identity, IDENTITY);
  assert.equal(batch.package.manifestSha256, MANIFEST_DIGEST);
  assert.equal(batch.comparison.samePackageIdentity, true);
  assert.equal(batch.comparison.referenceVerdict, "PASS");
  assert.deepEqual(batch.comparison.independentVerdicts, {
    rust: "UNSUPPORTED",
    go: "UNSUPPORTED",
    python: "UNSUPPORTED",
  });
  assert.equal(batch.comparison.integrityAndSourcesAgreement, true);
  assert.equal(batch.verifiers.length, 4);
  for (const entry of batch.verifiers) {
    assert.equal(entry.status, "EXECUTED");
    assert.match(entry.reportSha256 ?? "", /^[0-9a-f]{64}$/);
    assert.equal(entry.evaluatedAt, NOW);
  }
  assert.equal(batch.trustPolicy.id, POLICY_ID);
  assert.equal(batch.trustPolicy.sha256, "b".repeat(64));
});

test("INCOMPLETE is recorded, not converted to PASS", () => {
  const executions = replaceExecution(
    defaultExecutions(),
    executionFor("rust", reportFor("rust", { verdict: "INCOMPLETE" }), 2),
  );
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.deepEqual(problems, []);
  assert.equal(batch.ok, true);
  assert.equal(batch.comparison.independentVerdicts.rust, "INCOMPLETE");
  assert.notEqual(batch.comparison.independentVerdicts.rust, "PASS");
});

test("a packageIdentity disagreement is a problem", () => {
  const other = `sha256:${"2".repeat(64)}`;
  const executions = replaceExecution(
    defaultExecutions(),
    executionFor("go", reportFor("go", { identity: other }), 4),
  );
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.equal(batch.comparison.samePackageIdentity, false);
  assert.ok(
    problems.some((problem) => problem.includes("packageIdentity disagreement")),
    problems.join("\n"),
  );
});

test("a pinned implementationDigest mismatch is a problem", () => {
  const executions = replaceExecution(
    defaultExecutions(),
    executionFor(
      "rust",
      reportFor("rust", { implementationDigest: `sha256:${"0".repeat(64)}` }),
      4,
    ),
  );
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.ok(
    problems.some((problem) => problem.includes("implementationDigest") && problem.includes("pin")),
    problems.join("\n"),
  );
});

test("a missing report is recorded as NOT_PERFORMED and fails the batch", () => {
  const executions = defaultExecutions().filter((execution) => execution.name !== "python");
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  const python = batch.verifiers.find((entry) => entry.verifier === "python");
  assert.equal(python?.status, "NOT_PERFORMED");
  assert.ok(
    problems.some((problem) => problem.includes("python: not performed")),
    problems.join("\n"),
  );
});

test("an unparseable report is recorded as NOT_PERFORMED and fails the batch", () => {
  const executions = replaceExecution(defaultExecutions(), {
    name: "python",
    exitCode: 4,
    stdout: "{not json",
    stderr: "",
  });
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  const python = batch.verifiers.find((entry) => entry.verifier === "python");
  assert.equal(python?.status, "NOT_PERFORMED");
  assert.ok(
    problems.some((problem) => problem.includes("report parse failure")),
    problems.join("\n"),
  );
});

test("an exit code that contradicts the report verdict is a problem", () => {
  const executions = replaceExecution(
    defaultExecutions(),
    executionFor("rust", reportFor("rust"), 1),
  );
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.ok(
    problems.some((problem) => problem.includes("does not match report verdict")),
    problems.join("\n"),
  );
});

test("the reference report must be PASS", () => {
  const executions = replaceExecution(
    defaultExecutions(),
    executionFor("reference", reportFor("reference", { verdict: "FAIL" }), 1),
  );
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.ok(
    problems.some((problem) => problem.includes("expected PASS")),
    problems.join("\n"),
  );
});

test("recorded input mutations fail the batch", () => {
  const mutations = ["rust: package file was modified: artifacts/CORE-000.draft.md"];
  const { batch } = assembleBatch({
    ...optionsWith(defaultExecutions()),
    extraProblems: ["cannot make package/policy inputs read-only: EPERM"],
    inputIntegrity: { readOnlyDuringRuns: false, mutations },
  });
  assert.equal(batch.ok, false);
  assert.deepEqual(batch.inputIntegrity.mutations, mutations);
  assert.equal(batch.inputIntegrity.readOnlyDuringRuns, false);
  assert.ok(
    batch.problems.some((problem) => problem.includes("package file was modified")),
    batch.problems.join("\n"),
  );
  assert.ok(
    batch.problems.some((problem) => problem.includes("read-only")),
    batch.problems.join("\n"),
  );
});

test("a report without package.papVersion is a problem", () => {
  const broken = reportFor("go") as {
    package: Record<string, unknown>;
  } & Record<string, unknown>;
  delete broken.package.papVersion;
  const executions = replaceExecution(defaultExecutions(), executionFor("go", broken, 4));
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.ok(
    problems.some((problem) => problem.includes("package.papVersion is missing")),
    problems.join("\n"),
  );
});

test("an out-of-expected independent verdict fails the batch", () => {
  for (const [verdict, exitCode] of [
    ["FAIL", 1],
    ["UNTRUSTED", 3],
    ["NOT_EVALUATED", 2],
  ] as const) {
    const executions = replaceExecution(
      defaultExecutions(),
      executionFor("rust", reportFor("rust", { verdict }), exitCode),
    );
    const { batch, problems } = assembleBatch(optionsWith(executions));
    assert.equal(batch.ok, false);
    assert.ok(
      problems.some((problem) => problem.includes("outside the expected Phase 2a set")),
      problems.join("\n"),
    );
  }
});

test("a verdict/check-outcome contradiction fails the batch", () => {
  const passWithUnsupportedCheck = replaceExecution(
    defaultExecutions(),
    executionFor("rust", reportFor("rust", { verdict: "PASS", checkOutcome: "UNSUPPORTED" }), 0),
  );
  const passResult = assembleBatch(optionsWith(passWithUnsupportedCheck));
  assert.equal(passResult.batch.ok, false);
  assert.ok(
    passResult.problems.some((problem) =>
      problem.includes("verdict PASS contradicts required check"),
    ),
    passResult.problems.join("\n"),
  );

  const unsupportedWithFailCheck = replaceExecution(
    defaultExecutions(),
    executionFor("rust", reportFor("rust", { verdict: "UNSUPPORTED", checkOutcome: "FAIL" }), 4),
  );
  const failResult = assembleBatch(optionsWith(unsupportedWithFailCheck));
  assert.equal(failResult.batch.ok, false);
  assert.ok(
    failResult.problems.some((problem) => problem.includes("requires verdict FAIL")),
    failResult.problems.join("\n"),
  );
});

test("a check-level disagreement fails the batch", () => {
  const executions = replaceExecution(
    defaultExecutions(),
    executionFor("rust", reportFor("rust", { verdict: "UNSUPPORTED", checkOutcome: "FAIL" }), 4),
  );
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.equal(batch.comparison.checkAgreement, false);
  assert.ok(
    problems.some((problem) =>
      problem.includes("check-level disagreement on pap.check.digest-integrity/1"),
    ),
    problems.join("\n"),
  );
});

test("UNSUPPORTED, NOT_EVALUATED and ABSENT are not check disagreements", () => {
  const executions = defaultExecutions().map((execution) => {
    if (execution.name === "rust") {
      return executionFor("rust", reportFor("rust", { verdict: "PASS", checkOutcome: "PASS" }), 0);
    }
    if (execution.name === "go") {
      return executionFor(
        "go",
        reportFor("go", { verdict: "INCOMPLETE", checkOutcome: "NOT_EVALUATED" }),
        2,
      );
    }
    return execution;
  });
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.deepEqual(problems, []);
  assert.equal(batch.comparison.checkAgreement, true);
  assert.equal(batch.ok, true);
});

test("the batch records package input file types", () => {
  const { batch } = assembleBatch(optionsWith(defaultExecutions()));
  assert.deepEqual(batch.package.fileTypes, {
    "artifacts/CORE-000.draft.md": "file",
    "assurance-package.json": "file",
  });
});

test("a batch without recorded package file types fails closed", () => {
  const { packageFileTypes: _omitted, ...withoutTypes } = optionsWith(defaultExecutions());
  const { batch, problems } = assembleBatch(withoutTypes);
  assert.equal(batch.ok, false);
  assert.ok(
    problems.some((problem) => problem.includes("package file types were not recorded")),
    problems.join("\n"),
  );
});

test("evidence rendering refuses an invalid batch", () => {
  const executions = replaceExecution(
    defaultExecutions(),
    executionFor("rust", reportFor("rust", { verdict: "UNSUPPORTED", checkOutcome: "FAIL" }), 4),
  );
  const { batch } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.throws(
    () => renderEvidenceMarkdown(batch),
    /refusing to render evidence from a batch that is not ok/,
  );
});

test("an independent dimension disagreement fails the batch", () => {
  const broken = reportFor("go") as {
    dimensions: { integrity: { artifacts: string } };
  } & Record<string, unknown>;
  broken.dimensions.integrity.artifacts = "FAIL";
  const executions = replaceExecution(defaultExecutions(), executionFor("go", broken, 4));
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.equal(batch.comparison.integrityAndSourcesAgreement, false);
  assert.ok(
    problems.some((problem) => problem.includes("do not agree")),
    problems.join("\n"),
  );
});

test("all four runs must use the same pinned --now", () => {
  const executions = replaceExecution(
    defaultExecutions(),
    executionFor("go", reportFor("go", { evaluatedAt: "2026-11-07T00:00:00Z" }), 4),
  );
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.ok(
    problems.some((problem) => problem.includes("pinned --now")),
    problems.join("\n"),
  );
});

test("all four reports must carry the same absolute package and policy paths", () => {
  const otherPath = "/tmp/c6-other/package";
  const executions = replaceExecution(
    defaultExecutions(),
    executionFor("rust", reportFor("rust", { packagePath: otherPath }), 4),
  );
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.equal(batch.ok, false);
  assert.ok(
    problems.some((problem) => problem.includes("not the run package path")),
    problems.join("\n"),
  );
});

test("report hashes are taken from the exact verifier stdout", () => {
  const executions = defaultExecutions();
  const { batch } = assembleBatch(optionsWith(executions));
  for (const entry of batch.verifiers) {
    const execution = executions.find((candidate) => candidate.name === entry.verifier);
    assert.ok(execution);
    const expected = createHash("sha256").update(execution.stdout).digest("hex");
    assert.equal(entry.reportSha256, expected);
  }
});

test("parseVerifierReport rejects empty and invalid output", () => {
  assert.throws(() => parseVerifierReport("", "rust"), /wrote no report/);
  assert.throws(() => parseVerifierReport("{not json", "rust"), /not valid JSON/);
});

test("the evidence prose follows an independent PASS verdict", () => {
  const executions = defaultExecutions().map((execution) =>
    execution.name === "reference"
      ? execution
      : executionFor(
          execution.name,
          reportFor(execution.name, {
            verdict: "PASS",
            checkOutcome: "PASS",
          }),
          0,
        ),
  );
  const { batch, problems } = assembleBatch(optionsWith(executions));
  assert.deepEqual(problems, []);
  assert.equal(batch.ok, true);
  const markdown = renderEvidenceMarkdown(batch);
  assert.match(markdown, /At least one independent implementation evaluated/);
  assert.doesNotMatch(markdown, /Phase 2a only/);
});

test("the evidence record is deterministic and states the trust boundary", () => {
  const { batch } = assembleBatch(optionsWith(defaultExecutions()));
  const markdown = renderEvidenceMarkdown(batch);
  assert.equal(renderEvidenceMarkdown(batch), markdown);
  assert.match(markdown, new RegExp(COMMIT));
  assert.match(markdown, new RegExp(IDENTITY));
  assert.match(markdown, new RegExp(MANIFEST_DIGEST));
  assert.match(markdown, /e5da9ac404547579d184d2f47d33c1e1ac866495/);
  assert.match(markdown, /0539d883aed7a07fe19a3e83187c6a172daf1e4a7637231de6c64339a0f33b68/);
  assert.match(markdown, /0b31dac728fbfdfab4f2948ccede3b5957b17fc9/);
  assert.match(markdown, /Phase 2b/);
  assert.match(markdown, /UNSUPPORTED/);
  assert.match(markdown, /The reference verifier reports `PASS` \(exit 0\)/);
  assert.match(
    markdown,
    /The independent verdicts are rust: UNSUPPORTED, go: UNSUPPORTED, python: UNSUPPORTED/,
  );
  assert.match(markdown, /path-dependent/);
  assert.match(markdown, /not a required status/);
  for (const entry of batch.verifiers) {
    assert.match(markdown, new RegExp(entry.reportSha256 ?? "missing-hash"));
  }
});

function tar(args: readonly string[], cwd: string): void {
  const result = spawnSync("tar", [...args], { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

test("archive extraction rejects an absolute symbolic-link target before writing", {
  skip: process.platform === "win32",
}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-archive-symlink-abs-"));
  try {
    const source = path.join(root, "source", "owner-repo-sha");
    await mkdir(source, { recursive: true });
    await writeFile(path.join(source, "real.txt"), "real\n");
    await symlink("/etc/passwd", path.join(source, "escape"));
    const archive = path.join(root, "evil.tar.gz");
    tar(["-czf", archive, "owner-repo-sha"], path.join(root, "source"));

    const destination = path.join(root, "extracted");
    await assert.rejects(
      extractArchive(archive, destination),
      /archive symbolic link has an absolute target/,
    );
    await assert.rejects(access(destination), "a rejected archive must not create the destination");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("archive extraction rejects a relative symbolic link that escapes the destination", {
  skip: process.platform === "win32",
}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-archive-symlink-rel-"));
  try {
    const source = path.join(root, "source", "owner-repo-sha");
    await mkdir(source, { recursive: true });
    await writeFile(path.join(source, "real.txt"), "real\n");
    await symlink("../../outside-target", path.join(source, "escape"));
    const archive = path.join(root, "evil.tar.gz");
    tar(["-czf", archive, "owner-repo-sha"], path.join(root, "source"));

    await assert.rejects(
      extractArchive(archive, path.join(root, "extracted")),
      /symbolic link that escapes its destination/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("archive extraction allows a contained symbolic link", {
  skip: process.platform === "win32",
}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-archive-symlink-ok-"));
  try {
    const source = path.join(root, "source", "owner-repo-sha");
    await mkdir(source, { recursive: true });
    await writeFile(path.join(source, "real.txt"), "real\n");
    await symlink("real.txt", path.join(source, "inside"));
    const archive = path.join(root, "regular.tar.gz");
    tar(["-czf", archive, "owner-repo-sha"], path.join(root, "source"));

    const destination = path.join(root, "extracted");
    await extractArchive(archive, destination);
    assert.equal(await readFile(path.join(destination, "inside"), "utf8"), "real\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("archive extraction rejects an absolute path before writing", {
  skip: process.platform === "win32",
}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-archive-absolute-"));
  try {
    const source = path.join(root, "source");
    await mkdir(source);
    const absolute = path.join(source, "absolute.txt");
    await writeFile(absolute, "absolute\n");
    const archive = path.join(root, "evil.tar.gz");
    tar(["-P", "-czf", archive, absolute], root);
    const listing = spawnSync("tar", ["-tzf", archive], { encoding: "utf8" });
    assert.equal(listing.status, 0, listing.stderr);
    assert.ok(listing.stdout.startsWith("/"), "the fixture must contain an absolute path");

    const destination = path.join(root, "extracted");
    await assert.rejects(extractArchive(archive, destination), /archive contains an absolute path/);
    await assert.rejects(access(destination));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("archive extraction accepts a regular top-level-directory archive", {
  skip: process.platform === "win32",
}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-archive-regular-"));
  try {
    const source = path.join(root, "source", "owner-repo-sha");
    await mkdir(path.join(source, "src"), { recursive: true });
    await writeFile(path.join(source, "src", "main.txt"), "main\n");
    const archive = path.join(root, "regular.tar.gz");
    tar(["-czf", archive, "owner-repo-sha"], path.join(root, "source"));

    const destination = path.join(root, "extracted");
    await extractArchive(archive, destination);
    assert.equal(await readFile(path.join(destination, "src", "main.txt"), "utf8"), "main\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Archive download retry policy: offline stubs, no network.
// ---------------------------------------------------------------------------

const ARCHIVE_BODY = new TextEncoder().encode("pinned archive bytes\n");

/** The cache file name a pin maps to; asserted in the retry/stale-cache tests. */
const CACHE_NAME_FOR_RETRY_PIN = "pap.verifier.rust-0123456.tar.gz";

const RETRY_PIN: IndependentPin = {
  name: "rust",
  id: "pap.verifier.rust",
  version: "0.1.0",
  implementationDigest: `sha256:${"1".repeat(64)}`,
  repository: "example/pinned-archive",
  tag: "test",
  commit: "0123456789abcdef0123456789abcdef01234567",
  tarball: "https://example.invalid/pinned-archive.tar.gz",
  tarballSha256: createHash("sha256").update(ARCHIVE_BODY).digest("hex"),
  build: "none",
};

function statusResponse(status: number, body = "unavailable"): Response {
  return new Response(body, {
    status,
    statusText: status === 503 ? "Service Unavailable" : "",
  });
}

interface RetryStub {
  readonly fetch: ArchiveFetch;
  readonly sleep: (milliseconds: number) => Promise<void>;
  readonly sleeps: number[];
  readonly calls: () => number;
}

/** A fetch stub that serves the given responses in order and records the backoff. */
function retryStub(responses: readonly (() => Response | Promise<Response>)[]): RetryStub {
  let calls = 0;
  const sleeps: number[] = [];
  return {
    fetch: async () => {
      calls += 1;
      const next = responses[calls - 1];
      if (next === undefined) throw new Error(`unexpected fetch call ${calls}`);
      return next();
    },
    sleep: async (milliseconds) => {
      sleeps.push(milliseconds);
    },
    sleeps,
    calls: () => calls,
  };
}

test("fetchArchive retries a 503/503/200 sequence and verifies the pin", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-fetch-retry-"));
  try {
    const stub = retryStub([
      () => statusResponse(503),
      () => statusResponse(503),
      () => new Response(ARCHIVE_BODY, { status: 200 }),
    ]);
    const archive = await fetchArchive(RETRY_PIN, root, {
      fetch: stub.fetch,
      sleep: stub.sleep,
      random: () => 0.5,
    });

    // The cache file is keyed by pin identity, not by name: `rust` names both a
    // Phase 2a and a Phase 2b pin, and a name-keyed cache would hand one phase's
    // archive to the other.
    assert.equal(archive, path.join(root, CACHE_NAME_FOR_RETRY_PIN));
    assert.deepEqual(new Uint8Array(await readFile(archive)), ARCHIVE_BODY);
    assert.equal(stub.calls(), 3);
    assert.equal(stub.sleeps.length, 2);
    assert.ok(stub.sleeps[0] !== undefined && stub.sleeps[0] >= 500 && stub.sleeps[0] <= 1_000);
    assert.ok(stub.sleeps[1] !== undefined && stub.sleeps[1] >= 1_000 && stub.sleeps[1] <= 2_000);

    // The verified cached archive is reused without another network attempt.
    await fetchArchive(RETRY_PIN, root, { fetch: stub.fetch, sleep: stub.sleep });
    assert.equal(stub.calls(), 3);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("fetchArchive retries every retryable HTTP status once", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-fetch-statuses-"));
  try {
    for (const status of [429, 500, 502, 503, 504]) {
      await rm(path.join(root, CACHE_NAME_FOR_RETRY_PIN), { force: true });
      const stub = retryStub([
        () => statusResponse(status),
        () => new Response(ARCHIVE_BODY, { status: 200 }),
      ]);
      await fetchArchive(RETRY_PIN, root, { fetch: stub.fetch, sleep: stub.sleep });
      assert.equal(stub.calls(), 2, `${status} must be retried once`);
      assert.equal(stub.sleeps.length, 1);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("fetchArchive re-downloads a cached archive that does not match the pin", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-fetch-stale-cache-"));
  try {
    const cached = path.join(root, CACHE_NAME_FOR_RETRY_PIN);
    await writeFile(cached, "stale bytes");
    const stub = retryStub([
      () => statusResponse(503),
      () => new Response(ARCHIVE_BODY, { status: 200 }),
    ]);
    await fetchArchive(RETRY_PIN, root, { fetch: stub.fetch, sleep: stub.sleep });
    assert.deepEqual(new Uint8Array(await readFile(cached)), ARCHIVE_BODY);
    assert.equal(stub.calls(), 2);
    await assert.rejects(access(`${cached}.tmp`));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("fetchArchive exhausts persistent 5xx failures and names URL, status and attempts", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-fetch-exhausted-"));
  try {
    const stub = retryStub([
      () => statusResponse(503),
      () => statusResponse(503),
      () => statusResponse(503),
    ]);
    let message = "";
    await assert.rejects(
      fetchArchive(RETRY_PIN, root, { fetch: stub.fetch, sleep: stub.sleep }),
      (error: unknown) => {
        message = error instanceof Error ? error.message : String(error);
        return true;
      },
    );

    assert.ok(message.includes(RETRY_PIN.tarball), message);
    assert.match(message, /HTTP 503/);
    assert.match(message, new RegExp(`after ${ARCHIVE_FETCH_MAX_ATTEMPTS} attempts`));
    assert.equal(stub.calls(), ARCHIVE_FETCH_MAX_ATTEMPTS);
    assert.equal(stub.sleeps.length, ARCHIVE_FETCH_MAX_ATTEMPTS - 1);
    await assert.rejects(access(path.join(root, "rust.tar.gz")));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("fetchArchive does not retry a sha256 pin mismatch and writes no archive", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-fetch-mismatch-"));
  try {
    const tampered = new TextEncoder().encode("tampered archive bytes\n");
    const stub = retryStub([() => new Response(tampered, { status: 200 })]);
    await assert.rejects(
      fetchArchive(RETRY_PIN, root, { fetch: stub.fetch, sleep: stub.sleep }),
      /sha256 mismatch for/,
    );

    assert.equal(stub.calls(), 1);
    assert.equal(stub.sleeps.length, 0);
    await assert.rejects(access(path.join(root, "rust.tar.gz")));
    await assert.rejects(access(path.join(root, "rust.tar.gz.tmp")));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("fetchArchive does not retry a 403 or 404 response", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-fetch-terminal-"));
  try {
    for (const status of [403, 404]) {
      const stub = retryStub([() => statusResponse(status)]);
      await assert.rejects(
        fetchArchive(RETRY_PIN, root, { fetch: stub.fetch, sleep: stub.sleep }),
        new RegExp(`HTTP ${status}`),
      );
      assert.equal(stub.calls(), 1, `${status} must not be retried`);
      assert.equal(stub.sleeps.length, 0);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("fetchArchive retries a network error and then succeeds", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-fetch-network-"));
  try {
    const stub = retryStub([
      () => {
        throw new TypeError("fetch failed: connection reset by peer");
      },
      () => new Response(ARCHIVE_BODY, { status: 200 }),
    ]);
    const archive = await fetchArchive(RETRY_PIN, root, {
      fetch: stub.fetch,
      sleep: stub.sleep,
    });

    assert.deepEqual(new Uint8Array(await readFile(archive)), ARCHIVE_BODY);
    assert.equal(stub.calls(), 2);
    assert.equal(stub.sleeps.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("fetchArchive exhausts persistent network errors with the attempt count", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "c6-fetch-network-exhausted-"));
  try {
    const stub = retryStub([
      () => {
        throw new TypeError("fetch failed: socket hang up");
      },
      () => {
        throw new TypeError("fetch failed: socket hang up");
      },
      () => {
        throw new TypeError("fetch failed: socket hang up");
      },
    ]);
    let message = "";
    await assert.rejects(
      fetchArchive(RETRY_PIN, root, { fetch: stub.fetch, sleep: stub.sleep }),
      (error: unknown) => {
        message = error instanceof Error ? error.message : String(error);
        return true;
      },
    );

    assert.match(message, /after 3 attempts/);
    assert.match(message, /network error/);
    assert.match(message, /socket hang up/);
    assert.equal(stub.calls(), ARCHIVE_FETCH_MAX_ATTEMPTS);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("archive retry backoff is exponential, capped and jittered", () => {
  assert.equal(
    archiveRetryDelayMs(1, () => 0),
    500,
  );
  assert.equal(
    archiveRetryDelayMs(1, () => 0.999_999),
    1_000,
  );
  assert.equal(
    archiveRetryDelayMs(2, () => 0),
    1_000,
  );
  assert.equal(
    archiveRetryDelayMs(2, () => 0.999_999),
    2_000,
  );
  const capped = archiveRetryDelayMs(10, () => 0.5);
  assert.ok(capped >= ARCHIVE_FETCH_MAX_DELAY_MS / 2);
  assert.ok(capped <= ARCHIVE_FETCH_MAX_DELAY_MS);
});

test("Phase 2b pins name their internal build root and are distinct from the Phase 2a pins", () => {
  assert.equal(INDEPENDENT_PINS_PHASE2B.length, 3);
  for (const pin of INDEPENDENT_PINS_PHASE2B) {
    assert.ok(pin.sourceSubdir !== undefined, `${pin.name}: the Phase 2b archive nests its module`);
    assert.match(pin.commit, /^[0-9a-f]{40}$/);
    assert.match(pin.tarballSha256, /^[0-9a-f]{64}$/);
    assert.match(pin.implementationDigest, /^sha256:[0-9a-f]{64}$/);
    // A commit and a tarball that disagree with each other is the failure a
    // format check cannot see: pinning sha A while downloading sha B's archive.
    assert.ok(
      pin.tarball.endsWith(`/${pin.commit}.tar.gz`),
      `${pin.name}: the tarball URL must name the pinned commit`,
    );
    assert.ok(
      pin.tarball.includes(`/${pin.repository}/`),
      `${pin.name}: the tarball URL must name the pinned repository`,
    );
    // `go build .` fails in a nested module whose main package is not at the
    // module root, so the pin must say where to build.
    if (pin.name === "go") {
      assert.equal(pin.buildTarget, "./cmd/pap", "the Phase 2b go main package is nested");
    } else {
      assert.equal(pin.buildTarget, undefined, `${pin.name}: no build target is needed`);
    }
    // The Go verifier id is the same identifier in both phases by construction;
    // the commit and the digest are what must differ.
    assert.ok(
      !INDEPENDENT_PINS.some((phase2a) => phase2a.commit === pin.commit),
      `${pin.name}: the Phase 2b pin must not reuse a Phase 2a commit`,
    );
  }
  // The layout the repair branches actually have; a wrong root would fail the build.
  const roots = Object.fromEntries(
    INDEPENDENT_PINS_PHASE2B.map((pin) => [pin.name, pin.sourceSubdir]),
  );
  assert.deepEqual(roots, { rust: "verifier", go: "impl", python: "." });
});

// ---------------------------------------------------------------------------
// ODR-PAP-009 §2.3: the checkRecords comparison.
// ---------------------------------------------------------------------------

/** A check record shaped like the Phase 2b pins emit, overridable per field. */
function recordReport(
  name: VerifierName,
  overrides: Partial<{
    subjectDigests: Record<string, unknown>;
    scope: Record<string, unknown>;
    witnesses: unknown[];
  }> = {},
): Record<string, unknown> {
  const pin = INDEPENDENT_PINS_PHASE2B.find((candidate) => candidate.name === name);
  const report = reportFor(name, {
    verdict: "FAIL",
    checkOutcome: "FAIL",
    ...(pin === undefined ? {} : { id: pin.id, implementationDigest: pin.implementationDigest }),
  });
  const subjectDigests = overrides.subjectDigests ?? {
    package: "sha256:package",
    artifacts: [{ id: "artifact:acme", digest: "sha256:art" }],
    sources: [{ id: "SRC-ACME", digest: "sha256:src" }],
    inputs: [{ id: "input:project", digest: "sha256:in" }],
    claims: [{ kind: "provenance", digest: "sha256:cl" }],
  };
  const scope = overrides.scope ?? {
    artifacts: ["artifact:acme"],
    sources: ["SRC-ACME"],
    bindings: 1,
    evaluated: 1,
  };
  const witnesses = overrides.witnesses ?? [
    {
      type: "source-span",
      sourceId: "SRC-ACME",
      sourceDigest: "sha256:src",
      range: { start: 0, end: 4 },
      quoteDigest: "sha256:q",
      extractedDigest: "sha256:e",
    },
    // §2.3 requires exactly one per relation-consistency record.
    { type: "relation-violation-list", violations: [] },
  ];
  // Each record gets its own copy: sharing one object would make a per-check
  // mutation leak into the other two and hide exactly what these tests assert.
  report.checks = REQUIRED_CHECKS.map((checkId) => ({
    checkId,
    checkVersion: "1",
    subjectDigests: structuredClone(subjectDigests),
    scope: structuredClone(scope),
    checker: { id: "pap.verifier.x", version: "0.1.0", implementationDigest: "sha256:x" },
    outcome: "FAIL",
    witnesses,
    diagnostics: [],
  }));
  return report;
}

function recordsBatch(
  mutate: Partial<Record<"go" | "python" | "rust", (report: Record<string, unknown>) => void>> = {},
) {
  const executions = VERIFIER_ORDER.map((name) => {
    const report = recordReport(name);
    if (name !== "reference") mutate[name]?.(report);
    return executionFor(name, report, 1);
  });
  // The fixture reports carry Phase 2b identities, so the batch must be assembled
  // against the Phase 2b pins — otherwise every problem line is a pin mismatch and
  // the assertions below would be measuring the fixture, not the comparison.
  return assembleBatch({ ...optionsWith(executions), pins: INDEPENDENT_PINS_PHASE2B });
}

test("§2.3: agreeing records produce no checkRecordDifferences", () => {
  const { batch, problems } = recordsBatch();
  assert.deepEqual(batch.comparison.checkRecordDifferences, []);
  assert.equal(batch.comparison.checkRecordAgreement, true);
  // No pin mismatch: the fixture identities are validated against the Phase 2b
  // pins, which is what these tests are about. The batch still lacks a phase-2b
  // verdict policy (the independent FAILs and the reference's FAIL are rejected by
  // the Phase 2a rule), and that is a separate concern from the record comparison.
  assert.deepEqual(
    problems.filter((line) => line.includes("pin")),
    [],
  );
});

test("§2.3: a differing source-span digest is required even when every outcome agrees", () => {
  const { batch, problems } = recordsBatch({
    rust: (report) => {
      const checks = report.checks as Array<{ witnesses: Array<Record<string, unknown>> }>;
      const span = checks[0]?.witnesses.find((witness) => witness.type === "source-span");
      if (span !== undefined) span.sourceDigest = "sha256:manifest-value";
    },
  });
  assert.equal(batch.comparison.checkAgreement, true, "the outcomes still agree");
  assert.equal(batch.comparison.checkRecordAgreement, false);
  assert.ok(
    batch.comparison.checkRecordDifferences.some((line) => line.includes("witnesses[source-span]")),
  );
  assert.ok(problems.some((line) => line.includes("witnesses[source-span]")));
});

test("§2.3: subjectDigests are sets, so array order is not a difference", () => {
  const twoClaims = [
    { kind: "provenance", digest: "sha256:cl" },
    { kind: "relations", digest: "sha256:r" },
  ];
  const { batch } = recordsBatch({
    go: (report) => {
      for (const check of report.checks as Array<{ subjectDigests: Record<string, unknown> }>) {
        check.subjectDigests.claims = [...twoClaims];
      }
    },
    python: (report) => {
      for (const check of report.checks as Array<{ subjectDigests: Record<string, unknown> }>) {
        check.subjectDigests.claims = [twoClaims[1], twoClaims[0]];
      }
    },
    rust: (report) => {
      for (const check of report.checks as Array<{ subjectDigests: Record<string, unknown> }>) {
        check.subjectDigests.claims = [twoClaims[1], twoClaims[0]];
      }
    },
  });
  assert.deepEqual(batch.comparison.checkRecordDifferences, []);
});

test("§2.3: scope counters are exact, and a difference names the field", () => {
  const { batch } = recordsBatch({
    python: (report) => {
      for (const check of report.checks as Array<{ scope: Record<string, unknown> }>) {
        check.scope.evaluated = 0;
      }
    },
  });
  assert.ok(
    batch.comparison.checkRecordDifferences.some((line) => line.includes("scope.evaluated")),
  );
});

test("§2.3: the reference is not a peer — peers agreeing is enough", () => {
  const executions = VERIFIER_ORDER.map((name) => executionFor(name, recordReport(name), 1));
  const [first, ...rest] = executions;
  if (first === undefined) throw new Error("expected four executions");
  const reference = JSON.parse(first.stdout) as Record<string, unknown>;
  for (const check of reference.checks as Array<{ subjectDigests: Record<string, unknown> }>) {
    check.subjectDigests.package = "sha256:reference-only";
  }
  const { batch } = assembleBatch({
    ...optionsWith([{ ...first, stdout: JSON.stringify(reference) }, ...rest]),
    pins: INDEPENDENT_PINS_PHASE2B,
  });
  assert.equal(batch.comparison.checkRecordAgreement, true);
  assert.deepEqual(batch.comparison.checkRecordDifferences, []);
});

test("§2.3: a check record missing on one side is reported, not thrown", () => {
  const { batch } = recordsBatch({
    rust: (report) => {
      report.checks = [];
    },
  });
  assert.equal(batch.comparison.checkRecordAgreement, false);
  assert.ok(batch.comparison.checkRecordDifferences.some((line) => line.includes("record is")));
});

test("§2.3: scope members are compared per check, not as a union", () => {
  // A digest-integrity record carries artifacts/sources; only those are compared
  // there. A peer adding a source-quote member must not become a required failure.
  const { batch } = recordsBatch({
    python: (report) => {
      for (const check of report.checks as Array<{
        checkId: string;
        scope: Record<string, unknown>;
      }>) {
        if (check.checkId === "pap.check.digest-integrity/1") check.scope.bindings = 9;
      }
    },
  });
  assert.deepEqual(batch.comparison.checkRecordDifferences, []);
});

test("§2.3: claims are limited to the claim kind the check owns", () => {
  const { batch } = recordsBatch({
    python: (report) => {
      for (const check of report.checks as Array<{
        checkId: string;
        subjectDigests: { claims: unknown[] };
      }>) {
        if (check.checkId === "pap.check.source-quote/1") {
          check.subjectDigests.claims = [
            { kind: "provenance", digest: "sha256:cl" },
            { kind: "relations", digest: "sha256:r" },
          ];
        }
      }
    },
  });
  // The positive direction is not enough: a limit that drops everything compares
  // empty against empty and looks clean. A differing provenance digest must still
  // be caught on the check that owns it.
  const { batch: caught } = recordsBatch({
    rust: (report) => {
      for (const check of report.checks as Array<{
        checkId: string;
        subjectDigests: { claims: unknown[] };
      }>) {
        if (check.checkId === "pap.check.source-quote/1") {
          check.subjectDigests.claims = [{ kind: "provenance", digest: "sha256:other" }];
        }
      }
    },
  });
  assert.equal(caught.comparison.checkRecordAgreement, false);
  assert.ok(
    caught.comparison.checkRecordDifferences.some(
      (line) => line.includes("subjectDigests.claims") && line.includes("source-quote"),
    ),
  );
  assert.deepEqual(batch.comparison.checkRecordDifferences, []);
});

test("§2.3: a claim kind outside the check's own limit is not compared", () => {
  const { batch } = recordsBatch({
    python: (report) => {
      for (const check of report.checks as Array<{
        checkId: string;
        subjectDigests: { claims: unknown[] };
      }>) {
        if (check.checkId === "pap.check.source-quote/1") {
          check.subjectDigests.claims = [
            { kind: "provenance", digest: "sha256:cl" },
            { kind: "producerReport", digest: "sha256:extra" },
          ];
        }
      }
    },
  });
  assert.deepEqual(batch.comparison.checkRecordDifferences, []);
});

test("§2.3: identities.normalizedInputDigest is a required comparison", () => {
  const executions = VERIFIER_ORDER.map((name) => {
    const report = recordReport(name);
    (report.identities as Record<string, unknown>).normalizedInputDigest = "sha256:same";
    if (name === "rust") {
      (report.identities as Record<string, unknown>).normalizedInputDigest = "sha256:different";
    }
    return executionFor(name, report, 1);
  });
  const { batch, problems } = assembleBatch({
    ...optionsWith(executions),
    pins: INDEPENDENT_PINS_PHASE2B,
  });
  assert.equal(batch.comparison.checkRecordAgreement, false);
  assert.ok(
    batch.comparison.checkRecordDifferences.some((line) =>
      line.includes("identities.normalizedInputDigest"),
    ),
  );
  assert.ok(problems.some((line) => line.includes("normalizedInputDigest")));
});

test("§2.3: a duplicated span compares as a set but still shows in the type order", () => {
  // §2.3 says the source-span payloads are a set, so a repeated span is the same
  // member. §2.1 separately compares the ordered witness-type list, and a
  // repeated span does add an entry there. The two rules are not in conflict —
  // they catch different things — so the test asserts both.
  const { batch } = recordsBatch({
    python: (report) => {
      for (const check of report.checks as Array<{ witnesses: unknown[] }>) {
        const span = check.witnesses.find(
          (witness) => (witness as { type?: string }).type === "source-span",
        );
        if (span !== undefined) check.witnesses = [...check.witnesses, span];
      }
    },
  });
  assert.deepEqual(
    batch.comparison.checkRecordDifferences.filter((line) =>
      line.includes("witnesses[source-span]"),
    ),
    [],
    "the duplicated span must not be a set difference",
  );
  assert.ok(
    batch.comparison.checkRecordDifferences.some((line) => line.includes("witnesses[].type order")),
    "but the type sequence does differ, and §2.1 compares it",
  );
});

test("§2.3: zero relation-violation-list witnesses is a problem, not agreement", () => {
  const strip = (report: Record<string, unknown>) => {
    for (const check of report.checks as Array<{ witnesses: unknown[] }>) {
      check.witnesses = check.witnesses.filter(
        (witness) => (witness as { type?: string }).type !== "relation-violation-list",
      );
    }
  };
  const { batch } = recordsBatch({ go: strip, python: strip, rust: strip });
  assert.equal(batch.comparison.checkRecordAgreement, false);
  assert.ok(
    batch.comparison.checkRecordDifferences.some((line) => line.includes("exactly one")),
    "the missing list must be named even though all three peers agree",
  );
});

test("§2.3: two relation-violation-list witnesses is a problem, not agreement", () => {
  const duplicate = (report: Record<string, unknown>) => {
    for (const check of report.checks as Array<{ witnesses: unknown[] }>) {
      const list = check.witnesses.find(
        (witness) => (witness as { type?: string }).type === "relation-violation-list",
      );
      if (list !== undefined) check.witnesses = [...check.witnesses, list];
    }
  };
  const { batch } = recordsBatch({ go: duplicate, python: duplicate, rust: duplicate });
  assert.equal(batch.comparison.checkRecordAgreement, false);
  assert.ok(batch.comparison.checkRecordDifferences.some((line) => line.includes("exactly one")));
});

test("§2.3: set fields ignore a repeated member", () => {
  const { batch } = recordsBatch({
    python: (report) => {
      for (const check of report.checks as Array<{
        subjectDigests: { sources: unknown[] };
        scope: { sources: string[] };
      }>) {
        check.subjectDigests.sources = [
          ...check.subjectDigests.sources,
          check.subjectDigests.sources[0],
        ];
        check.scope.sources = [...check.scope.sources, ...check.scope.sources];
      }
    },
  });
  assert.deepEqual(batch.comparison.checkRecordDifferences, []);
});

test("§2.1: the witness type sequence is compared, payloads being equal", () => {
  const { batch } = recordsBatch({
    rust: (report) => {
      for (const check of report.checks as Array<{ witnesses: unknown[] }>) {
        check.witnesses = [...check.witnesses].reverse();
      }
    },
  });
  assert.equal(batch.comparison.checkRecordAgreement, false);
  assert.ok(
    batch.comparison.checkRecordDifferences.some((line) => line.includes("witnesses[].type order")),
  );
});
