/**
 * `bun run pipeline:independent --out <dir>` — C6 independent-verification batch.
 *
 * The batch is the #135/#216 evidence run: the reference verifier plus the three
 * blind-lab Phase 2a implementations, each run offline against the same CORE-000
 * package bytes, the same absolute trust-policy path and one pinned `--now`.
 *
 * The three independent implementations are built from public, pinned commit
 * archives (never copied from the blind-lab handoff reports). Every archive is
 * verified against its SHA-256 before extraction, including a cached archive,
 * and each report must self-identify with its pinned `implementationDigest`.
 *
 * A successful run means the verifier executed and produced a retained report;
 * it does not mean the report verdict is PASS. `UNSUPPORTED`/`INCOMPLETE` are
 * recorded as such and never converted to a pass. A missing report, an
 * unparseable report, an identity mismatch or a `packageIdentity` disagreement
 * is a problem and makes the command exit 1; the batch is still written so the
 * failure itself is retained.
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020Module from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";
import { renderEvidenceMarkdown } from "./evidence.js";
import { assertOutsideRepository, packCore000, REPO_ROOT } from "./pack.js";
import { resolveVerifierRelease } from "./verifier-release.js";
import { VERIFIER_RELEASE } from "./verifier-pin.js";

/** Single source of the pinned evaluation time, inside the policy window. */
export const PINNED_NOW_PATH = path.join(REPO_ROOT, "pipeline", "pinned-now.txt");

export async function readPinnedNow(): Promise<string> {
  const value = (await readFile(PINNED_NOW_PATH, "utf8")).trim();
  if (value.length === 0) {
    throw new Error(`${PINNED_NOW_PATH} is empty`);
  }
  return value;
}

/** The independent implementations are the blind-lab Gate 3 Phase 2a set. */
export const BLIND_LAB_PROVENANCE = {
  repository: "agent-federation/blind-lab",
  commit: "e5da9ac404547579d184d2f47d33c1e1ac866495",
  pullRequest: 42,
  handoff: "audit/c6-independent-2026-11-07",
} as const;

export const REQUIRED_CHECKS = [
  "pap.check.digest-integrity/1",
  "pap.check.source-quote/1",
  "pap.check.relation-consistency/1",
] as const;

export type VerifierName = "reference" | "rust" | "go" | "python";
export const VERIFIER_ORDER: readonly VerifierName[] = ["reference", "rust", "go", "python"];

export type Verdict =
  | "PASS"
  | "FAIL"
  | "INCOMPLETE"
  | "NOT_EVALUATED"
  | "UNTRUSTED"
  | "UNSUPPORTED";

const EXIT_CODE_BY_VERDICT: Record<Verdict, number> = {
  PASS: 0,
  FAIL: 1,
  INCOMPLETE: 2,
  NOT_EVALUATED: 2,
  UNTRUSTED: 3,
  UNSUPPORTED: 4,
};

/** PAP CLI exit codes that mean "the verifier executed and wrote a report". */
const EXECUTED_EXIT_CODES = new Set([0, 1, 2, 3, 4]);

export interface IndependentPin {
  readonly name: "rust" | "go" | "python";
  readonly id: string;
  readonly version: string;
  readonly implementationDigest: string;
  readonly repository: string;
  readonly tag: string;
  readonly commit: string;
  readonly tarball: string;
  readonly tarballSha256: string;
  readonly build: string;
  /**
   * Directory inside the extracted archive the build and the run happen in:
   * the Phase 2a archives put the module at their root, the Phase 2b ones nest
   * it, so the root belongs to the pin rather than to a guess.
   */
  readonly sourceSubdir?: string;
  /**
   * Package path passed to the build inside `sourceSubdir`. Defaults to `.`,
   * which is right for a root module; a nested layout (`impl/cmd/pap`) needs
   * the path, because `go build .` there fails with "no Go files".
   */
  readonly buildTarget?: string;
}

/**
 * Pins verified against the blind-lab C6 handoff (audit/c6-independent-2026-11-07)
 * and re-checked by this script on every run. The commit SHA plus the archive
 * SHA-256 plus the expected self-reported implementationDigest are the pin.
 */
export const INDEPENDENT_PINS: readonly IndependentPin[] = [
  {
    name: "rust",
    id: "pap.verifier.rust",
    version: "0.1.0",
    implementationDigest: "sha256:e5d6ab21a1ea94d17e0ed60f1873ca622db03b2fac70ebda0f172f24c4c1454d",
    repository: "agent-federation/contract-builder-independent-rs-v2",
    tag: "pap-rs-p2a-003-result",
    commit: "0b31dac728fbfdfab4f2948ccede3b5957b17fc9",
    tarball:
      "https://github.com/agent-federation/contract-builder-independent-rs-v2/archive/0b31dac728fbfdfab4f2948ccede3b5957b17fc9.tar.gz",
    tarballSha256: "0539d883aed7a07fe19a3e83187c6a172daf1e4a7637231de6c64339a0f33b68",
    build: "cargo build --release --offline",
  },
  {
    name: "go",
    id: "pap.verifier.go",
    version: "0.1.0",
    implementationDigest: "sha256:f386a6f8712bdb290be2b272d93bc70bfb589d6c4289bfbd9044b2b118c7dc14",
    repository: "agent-federation/contract-builder-independent-go-v2",
    tag: "pap-go-p2a-003-result",
    commit: "8d49d694ce9e3b081959f5325bc6a9972f7708de",
    tarball:
      "https://github.com/agent-federation/contract-builder-independent-go-v2/archive/8d49d694ce9e3b081959f5325bc6a9972f7708de.tar.gz",
    tarballSha256: "ccafd542b66024b6f64137ebd9af34d3d4a3965dd034f668f7c85a9b163cedbb",
    build: "go build -o pap .",
  },
  {
    name: "python",
    id: "pap.verifier.python",
    version: "0.1.0",
    implementationDigest: "sha256:367c40ff74b93d34b927485035000cbeb465f8e4ebcde8cd85c61743efd41393",
    repository: "agent-federation/contract-builder-independent-py-v2",
    tag: "pap-py-p2a-003-result",
    commit: "58f368cd9b46d88e20e6cd26f9169c65a807fc4b",
    tarball:
      "https://github.com/agent-federation/contract-builder-independent-py-v2/archive/58f368cd9b46d88e20e6cd26f9169c65a807fc4b.tar.gz",
    tarballSha256: "ad1d3326aec39edc255d1fbdd71e39a116454d9a6fd56302d9a7abb756522140",
    build: "none (Python standard library; run from the extracted tree)",
  },
];

/**
 * Pins for the **Phase 2b** independent set (ODR-PAP-007 T1): the repaired
 * branches that evaluate the three required checks. The audit history is in
 * `docs/architecture/phase-2b-evidence.md` §4.2; the values below are that
 * record's, re-checked by this script on every run — the archive hash catches a
 * moved branch, and a binary whose `--print-identity` disagrees with
 * `implementationDigest` fails the batch as a pin mismatch.
 */
export const INDEPENDENT_PINS_PHASE2B: readonly IndependentPin[] = [
  {
    name: "rust",
    id: "pap.verifier.rs-p2b",
    version: "0.1.0",
    implementationDigest: "sha256:db1bf70194780395d28dac34a7d7e497cbf3739f8355b51ebed541a4cc6f82f7",
    repository: "agent-federation/contract-builder-independent-rs-p2b",
    tag: "pap-rs-p2b-005",
    commit: "f97b37ae657502903ffef8b4e219d89072a9db92",
    tarball:
      "https://github.com/agent-federation/contract-builder-independent-rs-p2b/archive/f97b37ae657502903ffef8b4e219d89072a9db92.tar.gz",
    tarballSha256: "420d5da5c0bc39421299b0f9bb7d8b971f5953e89204affba26e1b147f883f41",
    build: "cargo build --release --offline",
    sourceSubdir: "verifier",
  },
  {
    name: "go",
    id: "pap.verifier.go",
    version: "0.1.0",
    implementationDigest: "sha256:029d237e2c2302c786b7977ed3572d3cd500006ce4eeec2a22669abdba9cd593",
    repository: "agent-federation/contract-builder-independent-go-p2b",
    tag: "pap-go-p2b-006",
    commit: "03a98d2ca1efd9d1a7231634a6ae1238a9055f05",
    tarball:
      "https://github.com/agent-federation/contract-builder-independent-go-p2b/archive/03a98d2ca1efd9d1a7231634a6ae1238a9055f05.tar.gz",
    tarballSha256: "22c441a0b167f0e7a1432c46b706856961b7c5d035f5f1915280ff04fad9077d",
    build: "go build -o pap ./cmd/pap",
    sourceSubdir: "impl",
    buildTarget: "./cmd/pap",
  },
  {
    name: "python",
    id: "pap.verifier.independent-py",
    version: "0.1.0",
    implementationDigest: "sha256:3c37bca4df23cd59c8d5b05eb0da922f71ca5d6e4128b9ddd68534cd8eccdece",
    repository: "agent-federation/contract-builder-independent-py-p2b",
    tag: "pap-py-p2b-005",
    commit: "f44b3b356745c2d3c0e720bad03b6b38cebb7c0a",
    tarball:
      "https://github.com/agent-federation/contract-builder-independent-py-p2b/archive/f44b3b356745c2d3c0e720bad03b6b38cebb7c0a.tar.gz",
    tarballSha256: "982f8fdac95be325f48a3fed040d4470260662d8369912f63379982a981b0ab9",
    build: "none (Python standard library; run from the extracted tree)",
    sourceSubdir: ".",
  },
];

const REFERENCE = {
  name: "reference" as const,
  id: "pap.verifier.reference",
  repository: "agent-federation/pap-verifier",
  command:
    "pap verify <package> --trust-policy <policy> --format json --now <pinned> " +
    "(the pinned released artifact, see pipeline/verifier-pin.ts)",
};

type JsonObject = Record<string, unknown>;

export interface VerifierExecution {
  readonly name: VerifierName;
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  /** Set when the process could not be started or its report could not be read. */
  readonly error?: string;
}

export interface InputIntegrity {
  readonly readOnlyDuringRuns: boolean;
  readonly mutations: readonly string[];
}

export interface AssembleOptions {
  readonly now: string;
  readonly packageDir: string;
  readonly policyPath: string;
  readonly manifestText: string;
  readonly packageFileDigests: Readonly<Record<string, string>>;
  /** lstat types recorded by `snapshotInputs`; verified again after every run. */
  readonly packageFileTypes?: Readonly<Record<string, string>>;
  readonly executions: readonly VerifierExecution[];
  /** Run-level diagnostics, such as a failure to make the inputs read-only. */
  readonly extraProblems?: readonly string[];
  /**
   * The pin set the reports are checked against. Defaults to the Phase 2a set,
   * which is what C6 has always run; a Phase 2b batch passes
   * `INDEPENDENT_PINS_PHASE2B`, whose verifier ids (`pap.verifier.rs-p2b`,
   * `pap.verifier.independent-py`) differ from the Phase 2a ones.
   */
  readonly pins?: readonly IndependentPin[];
  /** Input-protection result; mutations are also appended to the batch problems. */
  readonly inputIntegrity?: InputIntegrity;
}

export interface VerifierEntry {
  readonly verifier: VerifierName;
  readonly status: "EXECUTED" | "NOT_PERFORMED";
  readonly reason?: string;
  readonly id: string | null;
  readonly version: string | null;
  readonly implementationDigest: string | null;
  readonly checkerIdentities: readonly string[] | null;
  readonly verdict: Verdict | null;
  readonly evaluatedAt: string | null;
  readonly exitCode: number | null;
  readonly source: {
    // The reference is a released artifact, not a checkout (ODR-PAP-007 §6.5), so
    // this union has no "in-repo" member. CodeQL reports "logs sensitive data
    // returned by the process environment" at the top-level `main().catch(...)`
    // handler once this member is gone; the flagged line is unchanged from `main`,
    // the diff adds nothing that touches env, stderr or logging, and the child
    // spawn that reads `process.env` is identical. The narrowed union is the only
    // nearby change, and nothing reaches a log — see PR #354 for the evidence.
    readonly kind: "released-artifact" | "pinned-source-tarball";
    readonly repository: string;
    readonly commit: string | null;
    readonly tag: string | null;
    readonly tarball: string | null;
    readonly tarballSha256: string | null;
    readonly build: string | null;
    readonly command: string;
  };
  readonly checks: Readonly<Record<string, string>>;
  readonly dimensions: Readonly<Record<string, string | null>>;
  readonly report: string;
  readonly reportSha256: string | null;
}

export interface Comparison {
  readonly samePackageIdentity: boolean;
  readonly referenceVerdict: Verdict | null;
  readonly independentVerdicts: Readonly<Record<"rust" | "go" | "python", Verdict | null>>;
  readonly integrityAndSourcesAgreement: boolean;
  /** False when two reports actually evaluated the same required check differently. */
  readonly checkAgreement: boolean;
  /**
   * False when two independent reports disagree on a §2.3 required field of a
   * check record: subjectDigests, scope, witnesses. §2.7 keeps the reference out
   * of this comparison — only the independent implementations are peers.
   */
  readonly checkRecordAgreement: boolean;
  /** The §2.3 differences, one message per diverging field. */
  readonly checkRecordDifferences: readonly string[];
  /**
   * Records outside the required set that only some peers emit. §2.5 makes these
   * a gap to close rather than a disagreement, so they do not fail the batch.
   */
  readonly checkRecordGaps: readonly string[];
  readonly differences: readonly string[];
  readonly limitations: readonly string[];
}

export interface C6Batch {
  readonly schema: "c6-independent-batch/1";
  readonly provenance: typeof BLIND_LAB_PROVENANCE;
  readonly contractBuilderCommit: string;
  readonly pinnedNow: string;
  readonly trustPolicy: {
    readonly id: string;
    readonly path: string;
    readonly sha256: string;
  };
  readonly package: {
    readonly identity: string;
    readonly manifestSha256: string;
    readonly papVersion: string;
    readonly build: JsonObject;
    readonly artifacts: readonly JsonObject[];
    readonly sources: readonly unknown[];
    readonly files: Readonly<Record<string, string>>;
    /** lstat type per packaged file, so a symlink swap is visible in the audit record. */
    readonly fileTypes: Readonly<Record<string, string>>;
  };
  readonly inputIntegrity: InputIntegrity;
  readonly requiredChecks: readonly string[];
  readonly verifiers: readonly VerifierEntry[];
  readonly comparison: Comparison;
  readonly problems: readonly string[];
  readonly ok: boolean;
}

export interface BatchOutcome {
  readonly batch: C6Batch;
  readonly problems: readonly string[];
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sha256Hex(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function asObject(value: unknown, label: string): JsonObject {
  if (!isObject(value)) throw new Error(`${label} is not a JSON object`);
  return value;
}

function textOf(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function stringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((entry): entry is string => typeof entry === "string");
}

function nested(value: unknown, ...keys: readonly string[]): unknown {
  let current = value;
  for (const key of keys) {
    if (!isObject(current)) return undefined;
    current = current[key];
  }
  return current;
}

function isVerdict(value: unknown): value is Verdict {
  return (
    typeof value === "string" && Object.prototype.hasOwnProperty.call(EXIT_CODE_BY_VERDICT, value)
  );
}

/** Parse one verifier report; a non-object or invalid JSON is a parse failure. */
export function parseVerifierReport(text: string, label: string): JsonObject {
  if (text.trim().length === 0) {
    throw new Error(`${label}: the verifier wrote no report to stdout`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`${label}: report is not valid JSON: ${messageOf(error)}`);
  }
  return asObject(value, `${label}: report`);
}

// ---------------------------------------------------------------------------
// Fail-closed schema validation.
//
// The batch compares what four binaries emitted. Without validating them first,
// two reports broken in the same way compare equal and the batch reports
// agreement — the failure mode this comparison exists to prevent. A report that
// does not match Appendix C, or a check record that does not match Appendix D.5,
// is therefore a batch problem on the entry itself, recorded as NOT_PERFORMED,
// before any comparison runs.
// ---------------------------------------------------------------------------

/** The Ajv 2020 default export, typed the same way `pipeline/gate.ts` types it. */
const Ajv2020 = Ajv2020Module as unknown as new (
  options: Record<string, unknown>,
) => import("ajv").default;

const SCHEMA_DIR = path.join(REPO_ROOT, "pipeline", "schemas");
const REPORT_SCHEMA_ID = "urn:pap:0.1:verification-report";
const CHECK_RECORD_SCHEMA_ID = "urn:pap:0.1:check-record";

interface ReportValidators {
  readonly report: ValidateFunction;
  readonly checkRecord: ValidateFunction;
}

let validatorsPromise: Promise<ReportValidators> | null = null;
let loadedValidators: ReportValidators | null = null;
/** Test seam: lets a suite force one compile to fail and prove it is not cached. */
let compileOverride: (() => Promise<void> | void) | null = null;

/**
 * Compile the Appendix C and D.5 schemas once per process. A failure is not
 * cached: one transient read error would otherwise poison every later batch in
 * the process with the same rejection, which reads like a schema problem and is
 * not one.
 */
function loadReportValidators(): Promise<ReportValidators> {
  validatorsPromise ??= (async () => {
    if (compileOverride !== null) await compileOverride();
    const ajv = new Ajv2020({ strict: false, validateFormats: false, allErrors: true });
    for (const name of ["check-record", "verification-report", "trust-policy"]) {
      const schema = JSON.parse(
        await readFile(path.join(SCHEMA_DIR, `${name}.schema.json`), "utf8"),
      ) as object;
      ajv.addSchema(schema);
    }
    const report = ajv.getSchema(REPORT_SCHEMA_ID);
    const checkRecord = ajv.getSchema(CHECK_RECORD_SCHEMA_ID);
    if (report === undefined || checkRecord === undefined) {
      throw new Error("cannot compile the PAP report and check-record schemas");
    }
    loadedValidators = { report, checkRecord };
    return loadedValidators;
  })().catch((error: unknown) => {
    validatorsPromise = null;
    throw error;
  });
  return validatorsPromise;
}

/**
 * Compile the schemas once, before a batch is assembled. `assembleBatch` is
 * synchronous by design — it turns executions into a record and must not depend
 * on I/O ordering — so the caller resolves the validators first and the batch
 * reads them synchronously.
 */
export async function preloadReportValidators(): Promise<void> {
  await loadReportValidators();
}

/**
 * Test-only: drop the compiled validators and make the next compile fail once.
 * The reset is what makes the "not cached" property observable — a warmed cache
 * would otherwise answer without compiling at all.
 */
export function failNextValidatorCompile(fail: (() => never) | null): void {
  validatorsPromise = null;
  loadedValidators = null;
  compileOverride =
    fail === null
      ? null
      : () => {
          compileOverride = null;
          fail();
        };
}

function describeSchemaErrors(errors: readonly ErrorObject[] | null | undefined): string {
  if (errors === null || errors === undefined || errors.length === 0) return "no detail";
  return errors
    .slice(0, 4)
    .map((error) => `${error.instancePath || "/"} ${error.message ?? "invalid"}`)
    .join("; ");
}

/**
 * Validate one report against Appendix C and each of its `checks[]` entries
 * against Appendix D.5. Returns the problems to record; an empty list means the
 * report is shape-valid and may be compared.
 */
export function validateVerifierReport(report: JsonObject, label: string): string[] {
  const validators = loadedValidators;
  if (validators === null) {
    throw new Error("report validators are not compiled; call preloadReportValidators first");
  }
  if (!validators.report(report)) {
    return [
      `${label}: report does not match Appendix C (${describeSchemaErrors(validators.report.errors)})`,
    ];
  }
  const problems: string[] = [];
  const checks = Array.isArray(report.checks) ? report.checks : [];
  for (const [index, record] of checks.entries()) {
    if (!validators.checkRecord(record)) {
      problems.push(
        `${label}: checks[${index}] does not match Appendix D.5 (${describeSchemaErrors(validators.checkRecord.errors)})`,
      );
    }
  }
  return problems;
}

function checksFrom(report: JsonObject): Record<string, string> {
  const checks: Record<string, string> = {};
  const listed = report.checks;
  if (Array.isArray(listed)) {
    for (const item of listed) {
      const checkId = textOf(nested(item, "checkId"));
      const outcome = textOf(nested(item, "outcome"));
      if (checkId !== null && outcome !== null) checks[checkId] = outcome;
    }
  }
  const results = nested(report, "dimensions", "checks", "results");
  if (Array.isArray(results)) {
    for (const item of results) {
      const checkId = textOf(nested(item, "checkId"));
      const outcome = textOf(nested(item, "outcome"));
      if (checkId !== null && outcome !== null && checks[checkId] === undefined) {
        checks[checkId] = outcome;
      }
    }
  }
  for (const required of REQUIRED_CHECKS) {
    if (checks[required] === undefined) checks[required] = "ABSENT";
  }
  return checks;
}

function dimensionsFrom(report: JsonObject): Record<string, string | null> {
  const dimensions = isObject(report.dimensions) ? report.dimensions : {};
  return {
    "integrity.package": textOf(nested(dimensions, "integrity", "package")),
    "integrity.artifacts": textOf(nested(dimensions, "integrity", "artifacts")),
    "sources.availability": textOf(nested(dimensions, "sources", "availability")),
    "sources.integrity": textOf(nested(dimensions, "sources", "integrity")),
    "trust.policyDecision": textOf(nested(dimensions, "trust", "policyDecision")),
    verdict: textOf(report.verdict),
  };
}

function sourceFor(
  name: VerifierName,
  commit: string | null,
  pins: readonly IndependentPin[],
): VerifierEntry["source"] {
  if (name === "reference") {
    // The reference identity is a release now, so the batch records the release it
    // ran (tag + checksum) rather than a checkout commit. `commit` is null for the
    // reference: pinning a commit would describe a tree the run never executed.
    const release = VERIFIER_RELEASE;
    return {
      kind: "released-artifact",
      repository: REFERENCE.repository,
      commit: null,
      tag: release.releaseTag,
      tarball: `${release.packageName}@${release.version}`,
      tarballSha256: release.tarballSha256,
      build: null,
      command: REFERENCE.command,
    };
  }
  const pin = pins.find((candidate) => candidate.name === name);
  if (pin === undefined) throw new Error(`no pin for ${name}`);
  return {
    kind: "pinned-source-tarball",
    repository: pin.repository,
    commit: pin.commit,
    tag: pin.tag,
    tarball: pin.tarball,
    tarballSha256: pin.tarballSha256,
    build: pin.build,
    command:
      name === "python"
        ? "PYTHONPATH=. python3 -m pap_verifier verify <package> --trust-policy <policy> --format json --now <pinned>"
        : `./pap verify <package> --trust-policy <policy> --format json --now <pinned>`,
  };
}

function notPerformed(
  name: VerifierName,
  reason: string,
  commit: string | null,
  pins: readonly IndependentPin[],
): VerifierEntry {
  return {
    verifier: name,
    status: "NOT_PERFORMED",
    reason,
    id: null,
    version: null,
    implementationDigest: null,
    checkerIdentities: null,
    verdict: null,
    evaluatedAt: null,
    exitCode: null,
    source: sourceFor(name, commit, pins),
    checks: {},
    dimensions: {},
    report: `reports/${name}.json`,
    reportSha256: null,
  };
}

interface Described {
  readonly entry: VerifierEntry;
  readonly problems: readonly string[];
}

function describeExecuted(
  execution: VerifierExecution,
  report: JsonObject,
  options: AssembleOptions,
  manifest: JsonObject,
  commit: string | null,
): Described {
  const name = execution.name;
  const problems: string[] = [];
  const verifier = asObject(report.verifier, `${name}.verifier`);
  const identities = asObject(report.identities, `${name}.identities`);
  const pkg = asObject(report.package, `${name}.package`);
  const policy = asObject(report.policy, `${name}.policy`);

  const verdict = textOf(report.verdict);
  if (!isVerdict(verdict)) {
    throw new Error(`${name}: report verdict is missing or unknown`);
  }
  const exitCode = execution.exitCode;
  if (exitCode === null || !EXECUTED_EXIT_CODES.has(exitCode)) {
    throw new Error(
      `${name}: exit code ${String(exitCode)} is not a PAP verifier verdict exit (0-4)`,
    );
  }
  if (EXIT_CODE_BY_VERDICT[verdict] !== exitCode) {
    problems.push(
      `${name}: exit code ${exitCode} does not match report verdict ${verdict} (expected ${EXIT_CODE_BY_VERDICT[verdict]})`,
    );
  }

  const id = textOf(verifier.id);
  const version = textOf(verifier.version);
  const implementationDigest = textOf(verifier.implementationDigest);
  const checkerIdentities = stringArray(verifier.checkerIdentities);

  if (name === "reference") {
    if (id !== REFERENCE.id) {
      problems.push(
        `${name}: verifier id ${JSON.stringify(id)} does not match ${JSON.stringify(REFERENCE.id)}`,
      );
    }
    if (version === null) {
      problems.push(`${name}: verifier version is missing`);
    } else if (version !== VERIFIER_RELEASE.version) {
      problems.push(
        `${name}: verifier version ${JSON.stringify(version)} does not match the pinned release ${JSON.stringify(VERIFIER_RELEASE.version)}`,
      );
    }
    // The reference is a released artifact, so its identity is pinned like any
    // other: a digest that merely *exists* would let a different build stand in
    // for the one the evidence claims to have come from.
    if (implementationDigest === null) {
      problems.push(`${name}: verifier implementationDigest is missing`);
    } else if (implementationDigest !== VERIFIER_RELEASE.implementationDigest) {
      problems.push(
        `${name}: implementationDigest ${JSON.stringify(implementationDigest)} does not match the pinned release ${JSON.stringify(VERIFIER_RELEASE.implementationDigest)}`,
      );
    }
  } else {
    const pin = (options.pins ?? INDEPENDENT_PINS).find((candidate) => candidate.name === name);
    if (pin === undefined) throw new Error(`no pin for ${name}`);
    if (id !== pin.id) {
      problems.push(
        `${name}: verifier id ${JSON.stringify(id)} does not match the pin ${JSON.stringify(pin.id)}`,
      );
    }
    if (version !== pin.version) {
      problems.push(
        `${name}: verifier version ${JSON.stringify(version)} does not match the pin ${JSON.stringify(pin.version)}`,
      );
    }
    if (implementationDigest !== pin.implementationDigest) {
      problems.push(
        `${name}: implementationDigest ${JSON.stringify(implementationDigest)} does not match the pin ${JSON.stringify(pin.implementationDigest)}`,
      );
    }
  }

  const packageIdentity = textOf(identities.packageIdentity);
  if (packageIdentity === null || packageIdentity.length === 0) {
    throw new Error(`${name}: identities.packageIdentity is missing`);
  }
  if (textOf(pkg.identity) !== packageIdentity) {
    problems.push(
      `${name}: package.identity ${JSON.stringify(textOf(pkg.identity))} does not match identities.packageIdentity ${JSON.stringify(packageIdentity)}`,
    );
  }

  const reportedPackagePath = textOf(pkg.path);
  if (reportedPackagePath === null) {
    problems.push(`${name}: package.path is missing from the report`);
  } else if (path.resolve(reportedPackagePath) !== options.packageDir) {
    problems.push(
      `${name}: report package.path ${JSON.stringify(reportedPackagePath)} is not the run package path ${JSON.stringify(options.packageDir)}`,
    );
  }

  const reportedPolicyPath = textOf(policy.path);
  if (reportedPolicyPath === null) {
    problems.push(`${name}: policy.path is missing from the report`);
  } else if (path.resolve(reportedPolicyPath) !== options.policyPath) {
    problems.push(
      `${name}: report policy.path ${JSON.stringify(reportedPolicyPath)} is not the run policy path ${JSON.stringify(options.policyPath)}`,
    );
  }

  const policyId = textOf(policy.id);
  const policyDigest = textOf(policy.digest);
  if (policyId === null || policyId.length === 0) {
    problems.push(`${name}: policy.id is missing from the report`);
  }
  if (policyDigest === null || policyDigest.length === 0) {
    problems.push(`${name}: policy.digest is missing from the report`);
  }
  if (textOf(policy.state) !== "FRESH") {
    problems.push(
      `${name}: policy.state is ${JSON.stringify(textOf(policy.state))}, expected FRESH`,
    );
  }

  const evaluatedAt = textOf(report.evaluatedAt);
  if (evaluatedAt !== options.now) {
    problems.push(
      `${name}: evaluatedAt ${JSON.stringify(evaluatedAt)} is not the pinned --now ${JSON.stringify(options.now)}`,
    );
  }

  const papVersion = textOf(pkg.papVersion);
  if (papVersion === null || papVersion.length === 0) {
    problems.push(`${name}: package.papVersion is missing from the report`);
  }
  const manifestPapVersion = textOf(manifest.papVersion);
  if (papVersion !== null && manifestPapVersion !== null && papVersion !== manifestPapVersion) {
    problems.push(
      `${name}: report papVersion ${JSON.stringify(papVersion)} does not match the package manifest ${JSON.stringify(manifestPapVersion)}`,
    );
  }

  return {
    entry: {
      verifier: name,
      status: "EXECUTED",
      id,
      version,
      implementationDigest,
      checkerIdentities,
      verdict,
      evaluatedAt,
      exitCode,
      source: sourceFor(name, commit, options.pins ?? INDEPENDENT_PINS),
      checks: checksFrom(report),
      dimensions: dimensionsFrom(report),
      report: `reports/${name}.json`,
      reportSha256: sha256Hex(execution.stdout),
    },
    problems,
  };
}

/**
 * A required check FAIL must dominate the report verdict, and PASS must mean
 * every required check PASS. `UNSUPPORTED`/`NOT_EVALUATED`/`ABSENT` are not
 * contradictions on their own; only a positive evaluated outcome is compared.
 */
function checkOutcomeContradictions(entry: VerifierEntry): string[] {
  if (entry.status !== "EXECUTED" || entry.verdict === null) return [];
  const outcomes = REQUIRED_CHECKS.map((checkId) => ({
    checkId,
    outcome: entry.checks[checkId] ?? "ABSENT",
  }));
  const problems: string[] = [];
  if (entry.verdict === "PASS") {
    for (const { checkId, outcome } of outcomes) {
      if (outcome !== "PASS") {
        problems.push(
          `${entry.verifier}: verdict PASS contradicts required check ${checkId} outcome ${outcome}; PASS requires every required check to PASS`,
        );
      }
    }
  }
  if (entry.verdict !== "FAIL") {
    for (const { checkId, outcome } of outcomes) {
      if (outcome === "FAIL") {
        problems.push(
          `${entry.verifier}: verdict ${entry.verdict} contradicts required check ${checkId} outcome FAIL; a FAILed required check requires verdict FAIL`,
        );
      }
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------
// ODR-PAP-009 §2.3: the checkRecords comparison.
//
// The outcome comparison below reads only `checks[].outcome`. Phase 2b asks for
// the record content too, because two implementations can agree on every
// outcome and still disagree about the evidence inside the record — which is
// what the first blind batch did (F03: same verdict, different `sourceDigest`).
// Only the §2.3 required list is compared; everything §2.3 marks advisory is
// left out on purpose and recorded as a difference in the evidence instead.
// ---------------------------------------------------------------------------

interface CheckSubjectDigests {
  readonly package: string | null;
  readonly artifacts: readonly string[];
  readonly sources: readonly string[];
  readonly inputs: readonly string[];
  readonly claims: readonly string[];
}

/** One check record reduced to the fields §2.3 compares. */
interface CheckRecordView {
  readonly missing: boolean;
  readonly checkVersion: string | null;
  readonly subjectDigests: CheckSubjectDigests;
  readonly scope: Readonly<Record<string, string | number | readonly string[] | null>>;
  /** `source-span` keyed by its six compared fields. */
  readonly spans: readonly string[];
  /** Multiset of `kind:id` over `recomputed-digest` witnesses. */
  readonly recomputedSubjects: readonly string[];
  readonly violationLists: number;
  readonly violationEmptiness: readonly boolean[];
  /** §2.1 compares the ordered list of witness types. */
  readonly witnessTypes: readonly string[];
}

const SUBJECT_DIGEST_FIELDS = ["artifacts", "sources", "inputs", "claims"] as const;

/**
 * ODR-PAP-009 §2.3 per check: which `subjectDigests` arrays and which `scope`
 * members the required comparison covers. A union across all three would fail a
 * conformant implementation that reports a member another check owns — the
 * profile is explicit that the list differs per check.
 */
const REQUIRED_FIELDS: Readonly<
  Record<
    string,
    {
      readonly subjectDigests: readonly (typeof SUBJECT_DIGEST_FIELDS)[number][];
      readonly claimPrefixes: readonly string[] | null;
      readonly scopeSets: readonly string[];
      readonly scopeCounts: readonly string[];
    }
  >
> = {
  "pap.check.digest-integrity/1": {
    subjectDigests: ["artifacts", "sources", "inputs", "claims"],
    claimPrefixes: null,
    scopeSets: ["artifacts", "sources"],
    scopeCounts: [],
  },
  "pap.check.source-quote/1": {
    subjectDigests: ["sources", "claims"],
    claimPrefixes: ["provenance"],
    scopeSets: ["sources"],
    scopeCounts: ["bindings", "evaluated", "unavailable"],
  },
  "pap.check.relation-consistency/1": {
    subjectDigests: ["claims"],
    claimPrefixes: ["relations"],
    scopeSets: [],
    scopeCounts: ["entities", "edges"],
  },
};

const DEFAULT_FIELDS = REQUIRED_FIELDS["pap.check.digest-integrity/1"] as NonNullable<
  (typeof REQUIRED_FIELDS)[string]
>;

function requiredFields(checkId: string) {
  return REQUIRED_FIELDS[checkId] ?? DEFAULT_FIELDS;
}

/**
 * `(id, digest)` pairs as a sorted set. `limitTo` narrows to the claim files the
 * check actually owns (§2.3: source-quote covers provenance, relation-consistency
 * covers relations); `dropped` counts entries this reduction could not read, so a
 * malformed record is reported instead of quietly comparing equal.
 */
function subjectDigestSet(
  value: unknown,
  limitTo: readonly string[] | null = null,
  keyField: "id" | "kind" = "id",
): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    // `claims` entries carry `kind` (Appendix D.5: provenance/relations/
    // producerReport/reviews); artifacts, sources and inputs carry `id`.
    const id = textOf(nested(item, keyField));
    const digest = textOf(nested(item, "digest"));
    if (id === null || digest === null) continue;
    // A limit is a claim KIND ("provenance", "relations" — Appendix D.5's enum),
    // so the match is exact; a prefix rule would also admit a future
    // "provenanceArchive".
    if (limitTo !== null && !limitTo.includes(id)) continue;
    out.push(`${id}=${digest}`);
  }
  // A field §2.3 calls a set compares equal for the same members regardless of
  // how many times a report repeats one.
  return [...new Set(out)].sort();
}

function scopeCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sortedNames(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return [...new Set(value.filter((item): item is string => typeof item === "string"))].sort();
}

function spanKey(witness: unknown): string | null {
  if (textOf(nested(witness, "type")) !== "source-span") return null;
  const sourceId = textOf(nested(witness, "sourceId"));
  const sourceDigest = textOf(nested(witness, "sourceDigest"));
  const start = scopeCount(nested(witness, "range", "start"));
  const end = scopeCount(nested(witness, "range", "end"));
  const quoteDigest = textOf(nested(witness, "quoteDigest"));
  const extractedDigest = textOf(nested(witness, "extractedDigest"));
  if (
    sourceId === null ||
    sourceDigest === null ||
    start === null ||
    end === null ||
    quoteDigest === null ||
    extractedDigest === null
  ) {
    return null;
  }
  return `${sourceId}|${sourceDigest}|${start}|${end}|${quoteDigest}|${extractedDigest}`;
}

/**
 * Reduce one `checks[]` record to its §2.3 comparable view. A hostile or
 * malformed report yields an empty view rather than throwing: the comparison is
 * evidence, and a batch must record a disagreement instead of dying on it.
 */
export function checkRecordView(report: JsonObject, checkId: string): CheckRecordView {
  const fields = requiredFields(checkId);
  const listed = Array.isArray(report.checks) ? report.checks : [];
  const record = listed.find((item) => textOf(nested(item, "checkId")) === checkId);
  if (record === undefined) {
    return {
      missing: true,
      checkVersion: null,
      subjectDigests: { package: null, artifacts: [], sources: [], inputs: [], claims: [] },
      scope: {},
      spans: [],
      recomputedSubjects: [],
      violationLists: 0,
      violationEmptiness: [],
      witnessTypes: [],
    };
  }
  const digests = isObject(record.subjectDigests) ? record.subjectDigests : {};
  const scopeSource = isObject(record.scope) ? record.scope : {};
  const scope: Record<string, string | number | readonly string[] | null> = {};
  for (const key of fields.scopeSets) {
    const names = sortedNames(scopeSource[key]);
    if (names !== null) scope[key] = names;
  }
  for (const key of fields.scopeCounts) {
    const count = scopeCount(scopeSource[key]);
    if (count !== null) scope[key] = count;
  }
  const witnesses = Array.isArray(record.witnesses) ? record.witnesses : [];
  const witnessTypes: string[] = [];
  const spans: string[] = [];
  const recomputedSubjects: string[] = [];
  const violationEmptiness: boolean[] = [];
  for (const witness of witnesses) {
    const span = spanKey(witness);
    if (span !== null) spans.push(span);
    const type = textOf(nested(witness, "type"));
    if (type !== null) witnessTypes.push(type);
    if (type === "recomputed-digest") {
      const kind = textOf(nested(witness, "subject", "kind")) ?? "?";
      const id = textOf(nested(witness, "subject", "id")) ?? "";
      recomputedSubjects.push(`${kind}:${id}`);
    }
    if (type === "relation-violation-list") {
      const violations = nested(witness, "violations");
      violationEmptiness.push(Array.isArray(violations) && violations.length === 0);
    }
  }
  return {
    missing: false,
    checkVersion: textOf(record.checkVersion),
    subjectDigests: {
      package: textOf(digests.package),
      artifacts: fields.subjectDigests.includes("artifacts")
        ? subjectDigestSet(digests.artifacts)
        : [],
      sources: fields.subjectDigests.includes("sources") ? subjectDigestSet(digests.sources) : [],
      inputs: fields.subjectDigests.includes("inputs") ? subjectDigestSet(digests.inputs) : [],
      claims: fields.subjectDigests.includes("claims")
        ? subjectDigestSet(digests.claims, fields.claimPrefixes, "kind")
        : [],
    },
    scope,
    spans: [...new Set(spans)].sort(),
    recomputedSubjects: recomputedSubjects.sort(),
    violationLists: violationEmptiness.length,
    violationEmptiness,
    witnessTypes,
  };
}

function describeList(value: readonly string[]): string {
  return value.length === 0 ? "(none)" : value.join(",");
}

/**
 * Compare two views of the same check under the §2.3 required list, quoting both
 * sides so the batch record is auditable without re-reading the reports.
 */
export function compareCheckRecords(
  label: string,
  checkId: string,
  left: CheckRecordView,
  right: CheckRecordView,
): string[] {
  const prefix = `${label} ${checkId}`;
  if (left.missing || right.missing) {
    if (left.missing === right.missing) return [];
    return [`${prefix}: a check record is ${left.missing ? "left" : "right"}-missing`];
  }
  const problems: string[] = [];
  const differs = (name: string, a: string, b: string) => {
    if (a !== b) problems.push(`${prefix}: ${name} differs: left ${a}, right ${b}`);
  };
  differs("checkVersion", String(left.checkVersion), String(right.checkVersion));
  differs(
    "subjectDigests.package",
    left.subjectDigests.package ?? "(absent)",
    right.subjectDigests.package ?? "(absent)",
  );
  for (const key of SUBJECT_DIGEST_FIELDS) {
    differs(
      `subjectDigests.${key}`,
      describeList(left.subjectDigests[key]),
      describeList(right.subjectDigests[key]),
    );
  }
  for (const key of [
    ...new Set([...Object.keys(left.scope), ...Object.keys(right.scope)]),
  ].sort()) {
    const render = (value: string | number | readonly string[] | null | undefined): string =>
      value === undefined ? "(absent)" : Array.isArray(value) ? describeList(value) : String(value);
    differs(`scope.${key}`, render(left.scope[key]), render(right.scope[key]));
  }
  // §2.1 lists the ordered witness-type sequence as compared; §2.3 keeps the
  // payloads as sets/multisets. Both are checked, which is what "the same
  // witnesses in the same order, compared by content" means in practice.
  differs("witnesses[].type order", left.witnessTypes.join(">"), right.witnessTypes.join(">"));
  differs("witnesses[source-span]", describeList(left.spans), describeList(right.spans));
  differs(
    "witnesses[recomputed-digest]",
    describeList(left.recomputedSubjects),
    describeList(right.recomputedSubjects),
  );
  // §2.3 requires exactly one relation-violation-list witness. Two records that
  // both emit zero (or both emit two) previously agreed; the shape is now a
  // problem in its own right, on the check that owns it.
  if (checkId === "pap.check.relation-consistency/1") {
    for (const [side, view] of [
      ["left", left],
      ["right", right],
    ] as const) {
      if (view.violationLists !== 1) {
        problems.push(
          `${prefix}: the ${side} record carries ${view.violationLists} relation-violation-list witnesses, but §2.3 requires exactly one`,
        );
      }
    }
  }
  if (left.violationLists !== right.violationLists) {
    problems.push(
      `${prefix}: relation-violation-list count differs: left ${left.violationLists}, right ${right.violationLists}`,
    );
  } else if (
    [...left.violationEmptiness].sort().join() !== [...right.violationEmptiness].sort().join()
  ) {
    problems.push(`${prefix}: relation-violation-list emptiness differs`);
  }
  return problems;
}

/**
 * §2.3 across the independent implementations. The reference is deliberately
 * excluded: §2.7 makes it a source of expectations rather than a peer, so a
 * batch that agrees with itself is accepted even where every implementation
 * reads an ambiguous field the same "wrong" way.
 */
export function checkRecordDisagreements(
  entries: readonly VerifierEntry[],
  reports: ReadonlyMap<VerifierName, JsonObject>,
): string[] {
  const executed = entries.filter(
    (entry) => entry.verifier !== "reference" && entry.status === "EXECUTED",
  );
  if (executed.length < 2) return [];
  const problems: string[] = [];
  // §2.3 digest-integrity: the report carries `identities.normalizedInputDigest`
  // (RFC §8.4 step 5), not a record field, so it is compared here rather than in
  // the per-record loop below.
  const normalized = new Map<string, string>();
  for (const entry of executed) {
    const value = textOf(
      nested(reports.get(entry.verifier) ?? {}, "identities", "normalizedInputDigest"),
    );
    if (value !== null) normalized.set(entry.verifier, value);
  }
  const distinct = new Set(normalized.values());
  if (distinct.size > 1) {
    problems.push(
      `identities.normalizedInputDigest differs: ${[...normalized]
        .map(([name, value]) => `${name} ${value}`)
        .join(", ")}`,
    );
  }
  for (const [first, second] of pairsOf(executed)) {
    for (const checkId of REQUIRED_CHECKS) {
      problems.push(
        ...compareCheckRecords(
          `${first.verifier} vs ${second.verifier}`,
          checkId,
          checkRecordView(reports.get(first.verifier) ?? {}, checkId),
          checkRecordView(reports.get(second.verifier) ?? {}, checkId),
        ),
      );
    }
  }
  return problems;
}

/**
 * Records a peer emitted beyond the required set. §2.5 makes a check present on
 * one side and absent on the other a **gap to close**, not a disagreement, and
 * the profile only requires the §2.3 fields of the three required checks — so
 * these are listed for the evidence and do not fail the batch.
 */
export function checkRecordGaps(
  entries: readonly VerifierEntry[],
  reports: ReadonlyMap<VerifierName, JsonObject>,
): string[] {
  const executed = entries.filter(
    (entry) => entry.verifier !== "reference" && entry.status === "EXECUTED",
  );
  if (executed.length < 2) return [];
  const perPeer = new Map<VerifierName, Set<string>>();
  for (const entry of executed) {
    const report = reports.get(entry.verifier) ?? {};
    const listed = Array.isArray(report.checks) ? report.checks : [];
    perPeer.set(
      entry.verifier,
      new Set(
        listed
          .map((record) => textOf(nested(record, "checkId")))
          .filter((checkId): checkId is string => checkId !== null)
          .filter((checkId) => !(REQUIRED_CHECKS as readonly string[]).includes(checkId)),
      ),
    );
  }
  const gaps: string[] = [];
  for (const [name, own] of perPeer) {
    for (const [other, theirs] of perPeer) {
      if (name === other) continue;
      for (const checkId of own) {
        if (!theirs.has(checkId)) {
          gaps.push(
            `${name} reports ${checkId}, ${other} does not; §2.5 records this as a gap to close, not a disagreement`,
          );
        }
      }
    }
  }
  // A record two peers both emit but with diverging content is not a gap on that
  // pair; it is an advisory difference. Compared pairwise rather than over the
  // intersection of all peers: with three implementations, two may share an
  // extension record the third does not, and their disagreement would otherwise
  // be invisible.
  for (const [first, second] of pairsOf(executed)) {
    const leftOwn = perPeer.get(first.verifier);
    const rightOwn = perPeer.get(second.verifier);
    if (leftOwn === undefined || rightOwn === undefined) continue;
    const left = reports.get(first.verifier) ?? {};
    const right = reports.get(second.verifier) ?? {};
    for (const checkId of leftOwn) {
      if (!rightOwn.has(checkId)) continue;
      for (const line of compareCheckRecords(
        `${first.verifier} vs ${second.verifier}`,
        checkId,
        checkRecordView(left, checkId),
        checkRecordView(right, checkId),
      )) {
        gaps.push(`${line} (§2.5: advisory, outside the required set)`);
      }
    }
  }
  return [...new Set(gaps)];
}

function pairsOf<T>(items: readonly T[]): [T, T][] {
  const out: [T, T][] = [];
  for (let first = 0; first < items.length; first += 1) {
    for (let second = first + 1; second < items.length; second += 1) {
      const left = items[first];
      const right = items[second];
      if (left !== undefined && right !== undefined) out.push([left, right]);
    }
  }
  return out;
}

/**
 * A genuine disagreement on a check outcome that two reports both evaluated
 * (PASS/FAIL) is a batch problem. UNSUPPORTED, NOT_EVALUATED and ABSENT are not
 * disagreements by themselves.
 */
function checkDisagreements(entries: readonly VerifierEntry[]): string[] {
  const problems: string[] = [];
  for (const checkId of REQUIRED_CHECKS) {
    const evaluated = entries
      .filter((entry) => entry.status === "EXECUTED")
      .map((entry) => ({
        name: entry.verifier,
        outcome: entry.checks[checkId] ?? "ABSENT",
      }))
      .filter(({ outcome }) => outcome === "PASS" || outcome === "FAIL");
    if (new Set(evaluated.map(({ outcome }) => outcome)).size > 1) {
      problems.push(
        `check-level disagreement on ${checkId}: ${evaluated
          .map(({ name, outcome }) => `${name} ${outcome}`)
          .join(", ")}`,
      );
    }
  }
  return problems;
}

/**
 * Pure batch assembly: turn four executions plus the packed package into the
 * committed evidence record. It never throws for a bad report; it records a
 * `NOT_PERFORMED` entry or a problem and sets `ok` false, so the caller can
 * retain the failure evidence before exiting non-zero.
 */
export function assembleBatch(options: AssembleOptions): BatchOutcome {
  const problems: string[] = [
    ...(options.extraProblems ?? []),
    ...(options.inputIntegrity?.mutations ?? []),
  ];
  const packageDir = path.resolve(options.packageDir);
  const policyPath = path.resolve(options.policyPath);
  const normalized: AssembleOptions = {
    ...options,
    packageDir,
    policyPath,
  };
  const packageFileTypes: Readonly<Record<string, string>> = options.packageFileTypes ?? {};
  if (options.packageFileTypes === undefined) {
    problems.push("package file types were not recorded");
  }
  for (const [file, type] of Object.entries(packageFileTypes)) {
    if (type !== "file") {
      problems.push(`package file is not a regular file: ${file} (${type})`);
    }
  }

  let manifest: JsonObject = {};
  try {
    manifest = asObject(JSON.parse(options.manifestText), "assurance-package.json");
  } catch (error) {
    problems.push(`package manifest cannot be read: ${messageOf(error)}`);
  }

  if (textOf(manifest.papVersion) === null) {
    problems.push("package manifest papVersion is missing");
  }

  const revisions = new Set<string>();
  if (Array.isArray(manifest.sources)) {
    for (const source of manifest.sources) {
      const revision = textOf(nested(source, "acquisition", "revision"));
      if (revision !== null) revisions.add(revision);
    }
  }
  let commit = "";
  if (revisions.size === 0) {
    problems.push(
      "package manifest has no sources[].acquisition.revision; package identity cannot be bound to a commit",
    );
  } else if (revisions.size > 1) {
    problems.push(
      `package manifest sources disagree on acquisition.revision: ${[...revisions].sort().join(", ")}`,
    );
  } else {
    commit = [...revisions][0] ?? "";
    if (!/^[0-9a-f]{7,64}$/.test(commit)) {
      problems.push(`package manifest revision is not a git object id: ${JSON.stringify(commit)}`);
    }
  }

  const byName = new Map<VerifierName, VerifierExecution>();
  for (const execution of options.executions) byName.set(execution.name, execution);

  const pins = options.pins ?? INDEPENDENT_PINS;
  const entries: VerifierEntry[] = [];
  const reports = new Map<VerifierName, JsonObject>();

  for (const name of VERIFIER_ORDER) {
    const execution = byName.get(name);
    if (execution === undefined) {
      entries.push(
        notPerformed(
          name,
          "report missing: the verifier produced no execution",
          commit || null,
          pins,
        ),
      );
      continue;
    }
    if (execution.error !== undefined) {
      entries.push(notPerformed(name, `report missing: ${execution.error}`, commit || null, pins));
      continue;
    }
    if (execution.exitCode === null) {
      entries.push(
        notPerformed(
          name,
          "report missing: the verifier produced no exit code",
          commit || null,
          pins,
        ),
      );
      continue;
    }
    if (!EXECUTED_EXIT_CODES.has(execution.exitCode)) {
      entries.push(
        notPerformed(
          name,
          `unexpected exit code ${execution.exitCode}; the PAP verdict exits are 0-4`,
          commit || null,
          pins,
        ),
      );
      continue;
    }
    let report: JsonObject;
    try {
      report = parseVerifierReport(execution.stdout, name);
    } catch (error) {
      entries.push(
        notPerformed(name, `report parse failure: ${messageOf(error)}`, commit || null, pins),
      );
      continue;
    }
    // Fail closed before anything reads the record: a report that does not match
    // Appendix C, or a check record that does not match D.5, is recorded as
    // NOT_PERFORMED here and never reaches the comparison.
    const schemaProblems = validateVerifierReport(report, name);
    if (schemaProblems.length > 0) {
      entries.push(
        notPerformed(
          name,
          `report schema failure: ${schemaProblems.join("; ")}`,
          commit || null,
          pins,
        ),
      );
      problems.push(...schemaProblems);
      continue;
    }
    reports.set(name, report);
    let described: Described;
    try {
      described = describeExecuted(execution, report, normalized, manifest, commit || null);
    } catch (error) {
      entries.push(
        notPerformed(name, `report shape failure: ${messageOf(error)}`, commit || null, pins),
      );
      continue;
    }
    entries.push(described.entry);
    problems.push(...described.problems);
  }

  const executed = entries.filter((entry) => entry.status === "EXECUTED");
  for (const entry of entries) {
    if (entry.status === "NOT_PERFORMED") {
      problems.push(`${entry.verifier}: not performed: ${entry.reason ?? "unknown reason"}`);
    }
  }

  const identities = new Set(
    executed
      .map((entry) => {
        const report = reports.get(entry.verifier);
        return textOf(nested(report, "identities", "packageIdentity"));
      })
      .filter((identity): identity is string => identity !== null),
  );
  if (executed.length !== VERIFIER_ORDER.length) {
    problems.push(
      `expected ${VERIFIER_ORDER.length} executed verifier reports, got ${executed.length}`,
    );
  }
  if (identities.size > 1) {
    problems.push(`packageIdentity disagreement: ${[...identities].sort().join(", ")}`);
  }
  const samePackageIdentity = executed.length === VERIFIER_ORDER.length && identities.size === 1;

  const policyIds = new Set(
    executed
      .map((entry) => textOf(nested(reports.get(entry.verifier), "policy", "id")))
      .filter((value): value is string => value !== null),
  );
  const policyDigests = new Set(
    executed
      .map((entry) => textOf(nested(reports.get(entry.verifier), "policy", "digest")))
      .filter((value): value is string => value !== null),
  );
  if (policyIds.size > 1) {
    problems.push(`trust policy id disagreement: ${[...policyIds].sort().join(", ")}`);
  }
  if (policyDigests.size > 1) {
    problems.push(`trust policy digest disagreement: ${[...policyDigests].sort().join(", ")}`);
  }

  const reference = entries.find((entry) => entry.verifier === "reference");
  if (reference === undefined) {
    problems.push("reference: no entry was assembled");
  } else if (reference.status === "EXECUTED" && reference.verdict !== "PASS") {
    problems.push(`reference: verdict is ${JSON.stringify(reference.verdict)}, expected PASS`);
  }

  const identity =
    [...identities][0] ??
    executed
      .map((entry) => textOf(nested(reports.get(entry.verifier), "package", "identity")))
      .find((value): value is string => typeof value === "string" && value.length > 0) ??
    "";

  const policy = executed
    .map((entry) => reports.get(entry.verifier))
    .find((report) => report !== undefined);
  const policyId = textOf(nested(policy, "policy", "id")) ?? "";
  const policyDigest = textOf(nested(policy, "policy", "digest")) ?? "";
  const trustPolicySha256 = policyDigest.startsWith("sha256:")
    ? policyDigest.slice("sha256:".length)
    : policyDigest;

  const integrityAndSourcesAgreement =
    executed.length === VERIFIER_ORDER.length &&
    executed.every(
      (entry) =>
        entry.dimensions["integrity.package"] === "PASS" &&
        entry.dimensions["integrity.artifacts"] === "PASS" &&
        entry.dimensions["sources.availability"] === "PASS" &&
        entry.dimensions["sources.integrity"] === "PASS",
    );

  const independentVerdicts: Record<"rust" | "go" | "python", Verdict | null> = {
    rust: entries.find((entry) => entry.verifier === "rust")?.verdict ?? null,
    go: entries.find((entry) => entry.verifier === "go")?.verdict ?? null,
    python: entries.find((entry) => entry.verifier === "python")?.verdict ?? null,
  };

  // C6 expects Phase 2a outcomes only: FAIL/UNTRUSTED/NOT_EVALUATED on the
  // independent side are evidence of a broken or ambiguous run, not a pass.
  const expectedIndependentVerdicts = new Set<Verdict>(["PASS", "UNSUPPORTED", "INCOMPLETE"]);
  for (const name of ["rust", "go", "python"] as const) {
    const entry = entries.find((candidate) => candidate.verifier === name);
    if (entry?.status !== "EXECUTED") continue;
    if (entry.verdict === null || !expectedIndependentVerdicts.has(entry.verdict)) {
      problems.push(
        `${name}: independent verdict ${JSON.stringify(entry.verdict)} is outside the expected Phase 2a set (PASS, UNSUPPORTED, INCOMPLETE)`,
      );
    }
  }
  if (!integrityAndSourcesAgreement) {
    problems.push(
      "independent runs do not agree with the reference on package/artifact integrity or source availability",
    );
  }

  const checkContradictions = entries.flatMap(checkOutcomeContradictions);
  problems.push(...checkContradictions);
  const checkDisagreementProblems = checkDisagreements(entries);
  problems.push(...checkDisagreementProblems);
  const checkAgreement = checkDisagreementProblems.length === 0;

  // ODR-PAP-009 §2.3: agreement on outcomes is not agreement on the record.
  const checkRecordProblems = checkRecordDisagreements(entries, reports);
  problems.push(...checkRecordProblems);

  const independentEntries = entries.filter((entry) => entry.verifier !== "reference");
  const executedIndependent = independentEntries.filter((entry) => entry.status === "EXECUTED");
  const independentVerdictsText = independentEntries
    .map(
      (entry) =>
        `${entry.verifier} ${entry.status === "EXECUTED" ? (entry.verdict ?? "UNKNOWN") : "NOT_PERFORMED"}`,
    )
    .join(", ");
  const anyIndependentCheckEvaluated = executedIndependent.some((entry) =>
    REQUIRED_CHECKS.some((checkId) => ["PASS", "FAIL"].includes(entry.checks[checkId] ?? "ABSENT")),
  );
  const phase2aOnly =
    executedIndependent.length > 0 &&
    executedIndependent.every((entry) =>
      REQUIRED_CHECKS.every((checkId) =>
        ["UNSUPPORTED", "ABSENT", "NOT_EVALUATED"].includes(entry.checks[checkId] ?? "ABSENT"),
      ),
    );
  const differences = [
    `The reference verifier reports ${reference?.verdict ?? "NOT_PERFORMED"} on the three required checks.`,
    `The independent verdicts are ${independentVerdictsText}. A non-PASS independent verdict is recorded as-is and is never converted to PASS.`,
  ];
  const limitations = [
    integrityAndSourcesAgreement
      ? "The independent runs agree with the reference on packageIdentity and on package/artifact/source integrity and source availability."
      : "The independent runs do not all agree with the reference on packageIdentity or on package/artifact/source integrity and source availability; this batch is not valid evidence of agreement.",
    "The package is commit-bound: packageIdentity includes sources[].acquisition.revision, the packing checkout's git HEAD. Re-running from another commit, including the CI merge commit, produces a different identity.",
    "Verifier reports carry absolute package and policy paths, so the report SHA-256 values are path-dependent. The hashes in this batch are for the recorded run paths; CI regenerates them for its own checkout.",
    "All three independent implementations were produced in blind-lab by one owner/harness (two model families). This supports implementation independence, not team independence (the Gate 3 caveat).",
    phase2aOnly
      ? "The independent implementations are PAP v0.1 Phase 2a only; the required checks are not evaluated there and are Phase 2b scope, out of scope for C6."
      : anyIndependentCheckEvaluated
        ? "At least one independent implementation evaluated one or more required checks; the check matrix records the actual outcomes."
        : "No independent implementation executed its required checks in this batch.",
    anyIndependentCheckEvaluated
      ? "No CORE-000 claim is promoted to independently_verified; at least one independent check was evaluated, and the matrix records the outcome."
      : "No CORE-000 claim is promoted to independently_verified; H3 is executed-not-evaluated for the Phase 2b checks.",
  ];

  const build = isObject(manifest.build) ? manifest.build : {};
  const artifacts = Array.isArray(manifest.artifacts) ? manifest.artifacts.filter(isObject) : [];
  const sources = Array.isArray(manifest.sources) ? manifest.sources : [];

  const batch: C6Batch = {
    schema: "c6-independent-batch/1",
    provenance: BLIND_LAB_PROVENANCE,
    contractBuilderCommit: commit,
    pinnedNow: options.now,
    trustPolicy: {
      id: policyId,
      path: policyPath,
      sha256: trustPolicySha256,
    },
    package: {
      identity,
      manifestSha256: sha256Hex(options.manifestText),
      papVersion: textOf(manifest.papVersion) ?? "",
      build,
      artifacts,
      sources,
      files: options.packageFileDigests,
      fileTypes: packageFileTypes,
    },
    inputIntegrity: options.inputIntegrity ?? { readOnlyDuringRuns: false, mutations: [] },
    requiredChecks: REQUIRED_CHECKS,
    verifiers: entries,
    comparison: {
      samePackageIdentity,
      referenceVerdict: reference?.verdict ?? null,
      independentVerdicts,
      integrityAndSourcesAgreement,
      checkAgreement,
      checkRecordAgreement: checkRecordProblems.length === 0,
      checkRecordDifferences: checkRecordProblems,
      checkRecordGaps: checkRecordGaps(entries, reports),
      differences,
      limitations,
    },
    problems,
    ok: problems.length === 0,
  };
  return { batch, problems };
}

// ---------------------------------------------------------------------------
// CLI: fetch, build, run, assemble, write.
// ---------------------------------------------------------------------------

interface CommandOutcome {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly error?: string;
}

function runCommand(
  command: string,
  args: readonly string[],
  options: {
    readonly cwd: string;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly timeoutMs?: number;
  },
): Promise<CommandOutcome> {
  return new Promise((resolve) => {
    let settled = false;
    let stdout = "";
    let stderr = "";
    let spawnError: string | undefined;
    const finish = (code: number | null): void => {
      if (settled) return;
      settled = true;
      resolve({
        code,
        stdout,
        stderr,
        ...(spawnError === undefined ? {} : { error: spawnError }),
      });
    };
    try {
      const child = spawn(command, [...args], {
        cwd: options.cwd,
        env: { ...process.env, ...options.env },
        stdio: ["ignore", "pipe", "pipe"],
        timeout: options.timeoutMs ?? 15 * 60 * 1000,
      });
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk: string) => {
        stderr += chunk;
      });
      child.on("error", (error) => {
        spawnError = error.message;
        finish(null);
      });
      child.on("close", (code) => {
        finish(code);
      });
    } catch (error) {
      resolve({
        code: null,
        stdout: "",
        stderr: "",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

function tail(text: string, limit = 4000): string {
  return text.length <= limit ? text : text.slice(text.length - limit);
}

async function readBytes(file: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(file));
}

/**
 * True when `file` resolves to a regular file. `stat` follows symlinks, so a
 * launcher shipped as a link is used, while a dangling link or a link to a
 * directory is not — the case that would otherwise fail later with an opaque
 * import error.
 */
async function fileExists(file: string): Promise<boolean> {
  try {
    const found = await stat(file);
    return found.isFile();
  } catch {
    return false;
  }
}

async function sha256File(file: string): Promise<string> {
  return sha256Hex(await readBytes(file));
}

async function exists(file: string): Promise<boolean> {
  try {
    await readFile(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

/**
 * Archive downloads are retried only for failures that are plausibly transient:
 * HTTP 429, 500, 502, 503 and 504, plus a fetch rejection (connection reset,
 * DNS failure, timeout). A 403/404, a SHA-256 pin mismatch and an invalid
 * archive are never retried: those are pin or input errors, not flakes.
 */
const RETRYABLE_HTTP_STATUSES: ReadonlySet<number> = new Set([429, 500, 502, 503, 504]);

/** Total attempts per pinned archive, including the first one. */
export const ARCHIVE_FETCH_MAX_ATTEMPTS = 3;
/** Backoff delay after the first failed attempt; each retry doubles it. */
export const ARCHIVE_FETCH_BASE_DELAY_MS = 1_000;
/** Upper bound on the backoff delay before jitter. */
export const ARCHIVE_FETCH_MAX_DELAY_MS = 30_000;
/** Per-attempt request timeout; every attempt gets a fresh timeout. */
export const ARCHIVE_FETCH_TIMEOUT_MS = 120_000;

export type ArchiveFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface ArchiveFetchDependencies {
  /** Fetch implementation; tests inject an offline stub. */
  readonly fetch?: ArchiveFetch;
  /** Backoff sleep; tests inject a recorder so no wall-clock delay runs. */
  readonly sleep?: (milliseconds: number) => Promise<void>;
  /** Jitter source in [0, 1); tests pin it for a deterministic delay. */
  readonly random?: () => number;
}

/** Exponential backoff with equal jitter: the delay is in [cap/2, cap]. */
export function archiveRetryDelayMs(attempt: number, random: () => number = Math.random): number {
  const exponential = ARCHIVE_FETCH_BASE_DELAY_MS * 2 ** (attempt - 1);
  const capped = Math.min(exponential, ARCHIVE_FETCH_MAX_DELAY_MS);
  const half = Math.floor(capped / 2);
  return half + Math.floor(random() * (capped - half + 1));
}

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

/**
 * Download the pinned archive bytes, retrying transient failures with bounded
 * exponential backoff. The bytes are returned unverified; the caller checks
 * the pin digest, and a mismatch is a hard failure rather than a retry.
 */
async function downloadArchiveBytes(
  pin: IndependentPin,
  dependencies: ArchiveFetchDependencies,
): Promise<Uint8Array> {
  const fetchImpl =
    dependencies.fetch ??
    ((input: string | URL | Request, init?: RequestInit) => globalThis.fetch(input, init));
  const sleep = dependencies.sleep ?? defaultSleep;
  const random = dependencies.random ?? Math.random;

  for (let attempt = 1; attempt <= ARCHIVE_FETCH_MAX_ATTEMPTS; attempt += 1) {
    let response: Response;
    try {
      response = await fetchImpl(pin.tarball, {
        headers: { "user-agent": "contract-builder-c6-independent" },
        signal: AbortSignal.timeout(ARCHIVE_FETCH_TIMEOUT_MS),
      });
    } catch (error) {
      if (attempt === ARCHIVE_FETCH_MAX_ATTEMPTS) {
        throw new Error(
          `cannot download ${pin.tarball} after ${attempt} attempts: network error: ${messageOf(error)}`,
          { cause: error },
        );
      }
      await sleep(archiveRetryDelayMs(attempt, random));
      continue;
    }

    if (response.ok) {
      try {
        return new Uint8Array(await response.arrayBuffer());
      } catch (error) {
        if (attempt === ARCHIVE_FETCH_MAX_ATTEMPTS) {
          throw new Error(
            `cannot download ${pin.tarball} after ${attempt} attempts: network error while reading the body: ${messageOf(error)}`,
            { cause: error },
          );
        }
        await sleep(archiveRetryDelayMs(attempt, random));
        continue;
      }
    }

    const status = response.status;
    const failure = `HTTP ${status} ${response.statusText}`;
    try {
      await response.body?.cancel();
    } catch {
      // The response is being retried or discarded; nothing depends on the cancel.
    }
    if (!RETRYABLE_HTTP_STATUSES.has(status)) {
      throw new Error(`cannot download ${pin.tarball}: ${failure}; the status is not retryable`);
    }
    if (attempt === ARCHIVE_FETCH_MAX_ATTEMPTS) {
      throw new Error(`cannot download ${pin.tarball} after ${attempt} attempts: ${failure}`);
    }
    await sleep(archiveRetryDelayMs(attempt, random));
  }

  throw new Error(
    `cannot download ${pin.tarball} after ${ARCHIVE_FETCH_MAX_ATTEMPTS} attempts: retries exhausted`,
  );
}

export async function fetchArchive(
  pin: IndependentPin,
  tarballDir: string,
  dependencies: ArchiveFetchDependencies = {},
): Promise<string> {
  const destination = path.join(tarballDir, `${pinKey(pin)}.tar.gz`);
  if (await exists(destination)) {
    const actual = await sha256File(destination);
    if (actual === pin.tarballSha256) return destination;
    process.stderr.write(`c6: cached ${pin.name} archive does not match the pin; re-downloading\n`);
    await rm(destination, { force: true });
  }

  process.stderr.write(`c6: downloading ${pin.name} ${pin.commit}\n`);
  const bytes = await downloadArchiveBytes(pin, dependencies);
  const temp = `${destination}.tmp`;
  await writeFile(temp, bytes);
  const actual = sha256Hex(bytes);
  if (actual !== pin.tarballSha256) {
    await rm(temp, { force: true });
    throw new Error(
      `sha256 mismatch for ${pin.tarball}: expected ${pin.tarballSha256}, got ${actual}; re-pin and update the expected hash`,
    );
  }
  await rename(temp, destination);
  return destination;
}

async function listTar(archive: string, flag: string): Promise<string[]> {
  const outcome = await runCommand("tar", [flag, archive], {
    cwd: path.dirname(archive),
    env: { LC_ALL: "C" },
  });
  if (outcome.code !== 0) {
    throw new Error(
      `cannot list ${archive}: ${outcome.error ?? `tar exited ${String(outcome.code)}`}\n${tail(outcome.stderr)}`,
    );
  }
  return outcome.stdout.split("\n").filter((line) => line.length > 0);
}

/**
 * A pinned archive is extracted with `--strip-components=1`. Reject absolute
 * paths and parent-directory entries before extraction, and reject entry types
 * other than regular files, directories and symlinks. Symbolic links are allowed
 * because the pinned test corpus carries deliberate fixtures, but an absolute
 * link target is rejected here and every link is containment-checked after
 * extraction. Hard links are not needed by the pinned archives and fail closed.
 */
async function assertArchiveSafe(archive: string): Promise<void> {
  for (const name of await listTar(archive, "-tzf")) {
    if (name.startsWith("/") || /^[A-Za-z]:[\\/]/.test(name)) {
      throw new Error(`archive contains an absolute path: ${name}`);
    }
    if (name.split(/[\\/]/).includes("..")) {
      throw new Error(`archive contains a parent-directory entry: ${name}`);
    }
  }
  for (const line of await listTar(archive, "-tvzf")) {
    const type = line.charAt(0);
    if (line.includes(" link to ")) {
      throw new Error(
        `archive contains a hard link, only regular files, directories and contained symlinks are allowed: ${line.slice(0, 200)}`,
      );
    }
    if (type !== "-" && type !== "d" && type !== "l") {
      const kind = type === "h" ? "a hard link" : `entry type ${JSON.stringify(type)}`;
      throw new Error(
        `archive contains ${kind}, only regular files, directories and contained symlinks are allowed: ${line.slice(0, 200)}`,
      );
    }
    if (type === "l") {
      const target = line.split(" -> ").pop();
      if (target !== undefined && (target.startsWith("/") || /^[A-Za-z]:[\\/]/.test(target))) {
        throw new Error(`archive symbolic link has an absolute target: ${line.slice(0, 200)}`);
      }
    }
  }
}

/** Re-check the extracted tree: contained symlinks, regular files/directories only. */
async function assertExtractedTree(destination: string): Promise<void> {
  const root = await realpath(destination);
  const walk = async (directory: string, prefix: string): Promise<void> => {
    for (const name of await readdir(directory)) {
      const relative = prefix.length === 0 ? name : `${prefix}/${name}`;
      const full = path.join(directory, name);
      const info = await lstat(full);
      if (info.isSymbolicLink()) {
        const target = await readlink(full);
        if (target.startsWith("/") || /^[A-Za-z]:[\\/]/.test(target)) {
          throw new Error(
            `archive extraction created a symbolic link with an absolute target: ${relative} -> ${target}`,
          );
        }
        const resolved = path.resolve(directory, target);
        const within = path.relative(root, resolved);
        if (within.startsWith("..") || path.isAbsolute(within)) {
          throw new Error(
            `archive extraction created a symbolic link that escapes its destination: ${relative} -> ${target}`,
          );
        }
        continue;
      }
      if (info.isDirectory()) {
        await walk(full, relative);
        continue;
      }
      if (!info.isFile()) {
        throw new Error(`archive extraction created a non-regular file: ${relative}`);
      }
      const resolved = await realpath(full);
      if (resolved !== path.join(root, relative)) {
        throw new Error(`archive extraction escaped its destination: ${relative}`);
      }
    }
  };
  await walk(root, "");
}

/** Exported for the hostile-archive tests; the builder is its only production caller. */
export async function extractArchive(archive: string, destination: string): Promise<void> {
  await assertArchiveSafe(archive);
  await rm(destination, { recursive: true, force: true });
  await mkdir(destination, { recursive: true });
  const outcome = await runCommand(
    "tar",
    ["xzf", archive, "-C", destination, "--strip-components=1"],
    { cwd: destination },
  );
  if (outcome.code !== 0) {
    throw new Error(
      `cannot extract ${archive}: ${outcome.error ?? `tar exited ${String(outcome.code)}`}\n${tail(outcome.stderr)}`,
    );
  }
  await assertExtractedTree(destination);
}

interface PreparedVerifier {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
}

interface RunContext {
  readonly outDir: string;
  readonly packageDir: string;
  readonly policyPath: string;
  readonly now: string;
}

async function prepareIndependent(
  pin: IndependentPin,
  context: RunContext,
): Promise<PreparedVerifier> {
  const tarballDir = path.join(context.outDir, "tarballs");
  const buildRoot = path.join(context.outDir, "build");
  const cacheRoot = path.join(context.outDir, "cache");
  const tempRoot = path.join(context.outDir, "tmp");
  await mkdir(tarballDir, { recursive: true });
  await mkdir(buildRoot, { recursive: true });
  await mkdir(cacheRoot, { recursive: true });
  await mkdir(tempRoot, { recursive: true });

  const archive = await fetchArchive(pin, tarballDir);
  const extractedDir = path.join(buildRoot, pinKey(pin));
  await extractArchive(archive, extractedDir);
  const sourceDir =
    pin.sourceSubdir === undefined ? extractedDir : path.join(extractedDir, pin.sourceSubdir);

  if (pin.name === "rust") {
    const cargoHome = path.join(cacheRoot, "cargo-home");
    const targetDir = path.join(buildRoot, `${pinKey(pin)}-target`);
    await mkdir(cargoHome, { recursive: true });
    const outcome = await runCommand("cargo", ["build", "--release", "--offline"], {
      cwd: sourceDir,
      env: {
        CARGO_HOME: cargoHome,
        CARGO_TARGET_DIR: targetDir,
        TMPDIR: tempRoot,
      },
    });
    if (outcome.code !== 0) {
      throw new Error(
        `cargo build failed (${outcome.error ?? `exit ${String(outcome.code)}`})\n${tail(outcome.stderr)}`,
      );
    }
    return {
      command: path.join(targetDir, "release", "pap"),
      args: [],
      cwd: sourceDir,
      env: { TMPDIR: tempRoot },
    };
  }

  if (pin.name === "go") {
    const gocache = path.join(cacheRoot, "gocache");
    await mkdir(gocache, { recursive: true });
    const binary = path.join(buildRoot, `${pinKey(pin)}-bin`);
    // Hermetic: no toolchain switching and no module/toolchain download. The
    // pinned go.mod requires a Go >= 1.24.13; the CI runner has one.
    const outcome = await runCommand("go", ["build", "-o", binary, pin.buildTarget ?? "."], {
      cwd: sourceDir,
      env: {
        GOCACHE: gocache,
        GOTOOLCHAIN: "local",
        GOPROXY: "off",
        TMPDIR: tempRoot,
      },
    });
    if (outcome.code !== 0) {
      throw new Error(
        `go build failed (${outcome.error ?? `exit ${String(outcome.code)}`})\n${tail(outcome.stderr)}`,
      );
    }
    return {
      command: binary,
      args: [],
      cwd: sourceDir,
      env: { TMPDIR: tempRoot },
    };
  }

  // Python: standard library only; run from the extracted tree. The Phase 2a
  // archive exposes a module, the Phase 2b one ships a `pap-verify` launcher.
  const launcher = path.join(sourceDir, "pap-verify");
  if (await fileExists(launcher)) {
    return {
      command: "python3",
      args: [launcher],
      cwd: sourceDir,
      env: { PYTHONPATH: sourceDir, TMPDIR: tempRoot },
    };
  }
  return {
    command: "python3",
    args: ["-m", "pap_verifier"],
    cwd: sourceDir,
    env: { PYTHONPATH: sourceDir, TMPDIR: tempRoot },
  };
}

/**
 * Filesystem-safe key for one pin. The name alone collides across phases
 * (`go` is both a Phase 2a and a Phase 2b pin), and a colliding build root is
 * silent: the second extraction would simply overwrite the first.
 */
function pinKey(pin: IndependentPin): string {
  return `${pin.id}-${pin.commit.slice(0, 7)}`.replace(/[^A-Za-z0-9._-]/g, "_");
}

function verifierInvocation(
  prepared: PreparedVerifier,
  context: RunContext,
): {
  command: string;
  args: readonly string[];
  cwd: string;
  env: Readonly<Record<string, string>>;
} {
  return {
    command: prepared.command,
    args: [
      ...prepared.args,
      "verify",
      context.packageDir,
      "--trust-policy",
      context.policyPath,
      "--format",
      "json",
      "--now",
      context.now,
    ],
    cwd: prepared.cwd,
    env: prepared.env,
  };
}

interface ReferenceInvocation {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
}

function referenceInvocation(context: RunContext): ReferenceInvocation {
  // ODR-PAP-007 §6.5: the reference is the **released artifact**, not a checkout.
  // `resolveVerifierRelease` verifies the published checksum and reads
  // `implementationDigest` back from the binary, so the identity this batch records
  // for the reference is the released build's own, not whatever the working tree
  // contains at run time.
  return {
    command: process.execPath,
    args: [
      resolveVerifierRelease().entry,
      "verify",
      context.packageDir,
      "--trust-policy",
      context.policyPath,
      "--format",
      "json",
      "--now",
      context.now,
    ],
    cwd: REPO_ROOT,
    env: {},
  };
}

interface PackageEntries {
  readonly files: Record<string, string>;
  readonly types: Record<string, string>;
}

async function listPackageEntries(packageDir: string, prefix = ""): Promise<PackageEntries> {
  const files: Record<string, string> = {};
  const types: Record<string, string> = {};
  const entries = await readdir(path.join(packageDir, prefix), {
    withFileTypes: true,
  });
  for (const entry of entries) {
    const relative = prefix.length === 0 ? entry.name : `${prefix}/${entry.name}`;
    const full = path.join(packageDir, relative);
    const info = await lstat(full);
    if (info.isDirectory()) {
      const nested = await listPackageEntries(packageDir, relative);
      Object.assign(files, nested.files);
      Object.assign(types, nested.types);
      continue;
    }
    types[relative] = info.isFile() ? "file" : info.isSymbolicLink() ? "symlink" : "other";
    if (info.isFile()) {
      files[relative] = await sha256File(full);
    }
  }
  const sorted = (record: Record<string, string>): Record<string, string> =>
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { files: sorted(files), types: sorted(types) };
}

export interface InputSnapshot {
  readonly packageFiles: Readonly<Record<string, string>>;
  /** lstat type per packaged path; a symlink swap keeps the same bytes but is not a file. */
  readonly packageFileTypes: Readonly<Record<string, string>>;
  readonly policySha256: string;
}

/** Hash the package tree and the run-local policy copy before any verifier runs. */
export async function snapshotInputs(
  packageDir: string,
  policyPath: string,
): Promise<InputSnapshot> {
  const packageEntries = await listPackageEntries(packageDir);
  return {
    packageFiles: packageEntries.files,
    packageFileTypes: packageEntries.types,
    policySha256: await sha256File(policyPath),
  };
}

async function setTreeMode(target: string, readOnly: boolean): Promise<void> {
  const info = await stat(target);
  if (info.isDirectory()) {
    for (const entry of await readdir(target)) {
      await setTreeMode(path.join(target, entry), readOnly);
    }
    await chmod(target, readOnly ? 0o555 : 0o755);
    return;
  }
  if (info.isFile()) {
    await chmod(target, readOnly ? 0o444 : 0o644);
  }
}

/**
 * Make the packaged bytes and the run-local policy copy read-only. This is a
 * defence-in-depth measure: the owner can still chmod them back, which is why
 * `verifyInputsUnchanged` re-checks the hashes after every verifier.
 */
export async function makeInputsReadOnly(packageDir: string, policyPath: string): Promise<void> {
  await setTreeMode(packageDir, true);
  await chmod(policyPath, 0o444);
  await chmod(path.dirname(policyPath), 0o555);
}

/** Restore owner write permissions so the output directory can be cleaned up. */
export async function makeInputsWritable(packageDir: string, policyPath: string): Promise<void> {
  await chmod(path.dirname(policyPath), 0o755);
  await chmod(policyPath, 0o644);
  await setTreeMode(packageDir, false);
}

/**
 * Compare the package tree and policy copy with the pre-run snapshot. Anything
 * added, removed or changed is a mutation; the caller fails the batch closed and
 * skips the remaining verifiers.
 */
export async function verifyInputsUnchanged(
  snapshot: InputSnapshot,
  packageDir: string,
  policyPath: string,
  label: string,
): Promise<string[]> {
  let current: InputSnapshot;
  try {
    current = await snapshotInputs(packageDir, policyPath);
  } catch (error) {
    return [
      `${label}: cannot re-read package/policy inputs after the verifier: ${messageOf(error)}`,
    ];
  }
  const problems: string[] = [];
  for (const [file, type] of Object.entries(snapshot.packageFileTypes)) {
    const observedType = current.packageFileTypes[file];
    if (observedType === undefined) {
      problems.push(`${label}: package file was removed: ${file}`);
    } else if (observedType !== type) {
      problems.push(`${label}: package file type changed: ${file} (${type} -> ${observedType})`);
    } else if (type !== "file") {
      problems.push(`${label}: package file is not a regular file: ${file} (${type})`);
    }
  }
  for (const [file, digest] of Object.entries(snapshot.packageFiles)) {
    const observed = current.packageFiles[file];
    if (observed !== undefined && observed !== digest) {
      problems.push(`${label}: package file was modified: ${file}`);
    }
  }
  for (const file of Object.keys(current.packageFileTypes)) {
    if (snapshot.packageFileTypes[file] === undefined) {
      problems.push(`${label}: package file was added: ${file}`);
    }
  }
  if (current.policySha256 !== snapshot.policySha256) {
    problems.push(`${label}: the run-local trust policy was modified`);
  }
  return problems;
}

interface CliOptions {
  readonly outDir: string;
  readonly now: string | null;
  readonly evidence: string | null;
  readonly help: boolean;
}

function parseArgs(argv: readonly string[]): CliOptions {
  let outDir: string | undefined;
  let now: string | null = null;
  let evidence: string | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      return { outDir: "", now, evidence, help: true };
    }
    const takeValue = (name: string): string => {
      const value = argv[index + 1];
      if (value === undefined || value.length === 0) {
        throw new Error(`${name} requires a value`);
      }
      index += 1;
      return value;
    };
    if (arg === "--out") {
      outDir = takeValue("--out");
      continue;
    }
    if (arg !== undefined && arg.startsWith("--out=")) {
      outDir = arg.slice("--out=".length);
      if (outDir.length === 0) throw new Error("--out requires a directory");
      continue;
    }
    if (arg === "--now") {
      now = takeValue("--now");
      continue;
    }
    if (arg === "--evidence") {
      evidence = takeValue("--evidence");
      continue;
    }
    throw new Error(`unknown argument: ${String(arg)}`);
  }
  if (outDir === undefined) throw new Error("--out is required");
  return { outDir, now, evidence, help: false };
}

async function main(): Promise<void> {
  let options: CliOptions;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`c6: ${messageOf(error)}`);
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    console.log(
      "Usage: bun run pipeline:independent --out <dir> [--now <rfc3339>] [--evidence <file>] (--now defaults to pipeline/pinned-now.txt)",
    );
    return;
  }

  const now = options.now ?? (await readPinnedNow());
  const outDir = path.resolve(options.outDir);
  assertOutsideRepository(outDir);
  const packageDir = path.join(outDir, "package");
  const policySource = path.join(REPO_ROOT, "pipeline", "policy", "core000-trust-policy.json");
  const policyDir = path.join(outDir, "policy");
  const policyPath = path.join(policyDir, "core000-trust-policy.json");
  const reportsDir = path.join(outDir, "reports");
  await mkdir(reportsDir, { recursive: true });
  await mkdir(path.join(outDir, "tmp"), { recursive: true });
  await mkdir(policyDir, { recursive: true });
  await copyFile(policySource, policyPath);

  process.stderr.write(`c6: packing CORE-000 once into ${packageDir}\n`);
  await rm(packageDir, { recursive: true, force: true });
  await packCore000({ outDir: packageDir });

  const manifestText = new TextDecoder("utf-8").decode(
    await readBytes(path.join(packageDir, "assurance-package.json")),
  );
  const snapshot = await snapshotInputs(packageDir, policyPath);
  const context: RunContext = {
    outDir,
    packageDir,
    policyPath,
    now,
  };

  const extraProblems: string[] = [];
  const mutationProblems: string[] = [];
  let inputsReadOnly = false;
  try {
    await makeInputsReadOnly(packageDir, policyPath);
    inputsReadOnly = true;
  } catch (error) {
    extraProblems.push(`cannot make package/policy inputs read-only: ${messageOf(error)}`);
  }

  const executions: VerifierExecution[] = [];
  let mutated = false;

  const recordVerifier = async (
    name: VerifierName,
    invocation: {
      readonly command: string;
      readonly args: readonly string[];
      readonly cwd: string;
      readonly env: Readonly<Record<string, string>>;
    },
  ): Promise<void> => {
    const outcome = await runCommand(invocation.command, invocation.args, {
      cwd: invocation.cwd,
      env: invocation.env,
    });
    executions.push({
      name,
      exitCode: outcome.code,
      stdout: outcome.stdout,
      stderr: outcome.stderr,
      ...(outcome.error === undefined ? {} : { error: outcome.error }),
    });
    const changes = await verifyInputsUnchanged(snapshot, packageDir, policyPath, name);
    if (changes.length > 0) {
      mutated = true;
      mutationProblems.push(...changes);
    }
  };

  try {
    process.stderr.write("c6: running the reference verifier\n");
    await recordVerifier("reference", referenceInvocation(context));
    for (const pin of INDEPENDENT_PINS) {
      if (mutated) {
        executions.push({
          name: pin.name,
          exitCode: null,
          stdout: "",
          stderr: "",
          error: "skipped after an earlier verifier modified package or policy inputs",
        });
        continue;
      }
      process.stderr.write(`c6: preparing the ${pin.name} verifier\n`);
      let prepared: PreparedVerifier;
      try {
        prepared = await prepareIndependent(pin, context);
      } catch (error) {
        executions.push({
          name: pin.name,
          exitCode: null,
          stdout: "",
          stderr: "",
          error: `cannot build the pinned ${pin.name} verifier: ${messageOf(error)}`,
        });
        continue;
      }
      process.stderr.write(`c6: running the ${pin.name} verifier\n`);
      await recordVerifier(pin.name, verifierInvocation(prepared, context));
    }
  } finally {
    try {
      await makeInputsWritable(packageDir, policyPath);
    } catch (error) {
      extraProblems.push(
        `cannot restore write permissions on package/policy inputs: ${messageOf(error)}`,
      );
    }
  }

  if (mutated) {
    console.error("c6: package or policy inputs changed during verifier execution; failing closed");
    for (const problem of mutationProblems) console.error(`  - ${problem}`);
  }

  for (const execution of executions) {
    if (execution.stdout.length === 0) continue;
    await writeFile(path.join(reportsDir, `${execution.name}.json`), execution.stdout);
  }

  await preloadReportValidators();
  const outcome = assembleBatch({
    now,
    packageDir,
    policyPath,
    manifestText,
    packageFileDigests: snapshot.packageFiles,
    packageFileTypes: snapshot.packageFileTypes,
    executions,
    extraProblems,
    inputIntegrity: {
      readOnlyDuringRuns: inputsReadOnly,
      mutations: mutationProblems,
    },
  });
  await writeFile(path.join(outDir, "batch.json"), `${JSON.stringify(outcome.batch, null, 2)}\n`);

  if (outcome.problems.length > 0) {
    console.error("c6: batch is NOT valid:");
    for (const problem of outcome.problems) console.error(`  - ${problem}`);
  } else {
    console.log(
      `c6: batch ok: ${outcome.batch.package.identity} at ${outcome.batch.contractBuilderCommit}`,
    );
    for (const entry of outcome.batch.verifiers) {
      console.log(
        `  ${entry.verifier.padEnd(9)} ${String(entry.verdict).padEnd(12)} exit ${String(entry.exitCode).padEnd(2)} ${entry.reportSha256 ?? "-"}`,
      );
    }
  }

  if (options.evidence !== null) {
    if (!outcome.batch.ok) {
      console.error(`c6: refusing to write ${options.evidence} from an invalid batch`);
    } else {
      const evidencePath = path.resolve(options.evidence);
      await writeFile(evidencePath, renderEvidenceMarkdown(outcome.batch));
      console.log(`c6: wrote evidence record ${evidencePath}`);
    }
  }

  process.exitCode = outcome.batch.ok ? 0 : 1;
}

const invokedPath = process.argv[1] === undefined ? "" : path.resolve(process.argv[1]);
if (invokedPath === fileURLToPath(import.meta.url)) {
  void main().catch((error: unknown) => {
    console.error(`c6: ${messageOf(error)}`);
    process.exitCode = 1;
  });
}
