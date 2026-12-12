import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { VERIFIER_RELEASE } from "../verifier-pin.js";
import {
  assembleBatch,
  INDEPENDENT_PINS,
  preloadReportValidators,
  REQUIRED_CHECKS,
  VERIFIER_ORDER,
  type AssembleOptions,
  type BatchOutcome,
  type Verdict,
  type VerifierExecution,
  type VerifierName,
} from "../independent.js";

export const PACKAGE_DIR = "/tmp/c6-test/package";
export const POLICY_PATH = "/tmp/c6-test/policy/core000-trust-policy.json";
export const NOW = readFileSync(new URL("../pinned-now.txt", import.meta.url), "utf8").trim();
export const IDENTITY = `sha256:${"a".repeat(64)}`;
export const POLICY_ID = "policy-core000-unsigned-2026-11";
export const POLICY_DIGEST = `sha256:${"b".repeat(64)}`;
export const COMMIT = "c".repeat(40);
/**
 * The reference verifier is a released artifact since the C6 re-point
 * (ODR-PAP-007 §6.5), so a fixture report claiming to come from it must carry the
 * released build's own digest, not a placeholder: the batch now pins it.
 */
export const REFERENCE_DIGEST = VERIFIER_RELEASE.implementationDigest;

export const MANIFEST = `${JSON.stringify(
  {
    papVersion: "0.1",
    build: {
      engineVersion: "0.1.0",
      manifestVersion: "0.1",
      inputDigest: `sha256:${"d".repeat(64)}`,
      normalizedInputDigest: `sha256:${"e".repeat(64)}`,
      extensions: [{ id: "core000", kind: "profile", version: "0.1.0" }],
    },
    artifacts: [
      {
        id: "artifact:core000-draft",
        path: "artifacts/CORE-000.draft.md",
        digest: `sha256:${"f".repeat(64)}`,
      },
    ],
    sources: [
      {
        id: "SRC-ENGINE-CONTRACT",
        path: "sources/engine-public-contract.md",
        digest: `sha256:${"1".repeat(64)}`,
        acquisition: { method: "git", revision: COMMIT },
      },
    ],
  },
  null,
  2,
)}\n`;

export const MANIFEST_DIGEST = createHash("sha256").update(MANIFEST).digest("hex");

export interface ReportOverrides {
  readonly identity: string;
  readonly verdict: Verdict;
  readonly id: string;
  readonly version: string;
  readonly implementationDigest: string;
  readonly evaluatedAt: string;
  readonly packagePath: string;
  readonly policyPath: string;
  readonly policyDigest: string;
  readonly checkOutcome: string;
}

export function reportFor(
  name: VerifierName,
  overrides: Partial<ReportOverrides> = {},
): Record<string, unknown> {
  const independent = INDEPENDENT_PINS.find((pin) => pin.name === name);
  const id = overrides.id ?? independent?.id ?? "pap.verifier.reference";
  const version = overrides.version ?? independent?.version ?? "0.1.0";
  const implementationDigest =
    overrides.implementationDigest ?? independent?.implementationDigest ?? REFERENCE_DIGEST;
  const verdict = overrides.verdict ?? (name === "reference" ? "PASS" : "UNSUPPORTED");
  const checkOutcome = overrides.checkOutcome ?? (name === "reference" ? "PASS" : "UNSUPPORTED");
  const checks = Object.fromEntries(REQUIRED_CHECKS.map((checkId) => [checkId, checkOutcome]));
  return {
    reportVersion: "0.1",
    verifier: {
      id,
      version,
      implementationDigest,
      checkerIdentities: [`sha256:${"7".repeat(64)}`],
    },
    verdict,
    evaluatedAt: overrides.evaluatedAt ?? NOW,
    // Every field Appendix C requires. The batch validates this report against the
    // schema before comparing, so an under-filled fixture is now a schema failure
    // rather than a silently-passing test.
    identities: {
      packageIdentity: overrides.identity ?? IDENTITY,
      artifacts: [],
      sources: [],
      normalizedInputDigest: `sha256:${"8".repeat(64)}`,
      extensionClosureDigest: `sha256:${"9".repeat(64)}`,
      checkerIdentity: `sha256:${"7".repeat(64)}`,
      verificationRecordIdentity: `sha256:${"6".repeat(64)}`,
    },
    package: {
      identity: overrides.identity ?? IDENTITY,
      papVersion: "0.1",
      path: overrides.packagePath ?? PACKAGE_DIR,
    },
    policy: {
      id: POLICY_ID,
      digest: overrides.policyDigest ?? POLICY_DIGEST,
      path: overrides.policyPath ?? POLICY_PATH,
      state: "FRESH",
    },
    dimensions: {
      integrity: { package: "PASS", artifacts: "PASS" },
      sources: { availability: "PASS", integrity: "PASS" },
      signature: { validity: "NOT_EVALUATED" },
      trust: {
        policyDecision: "NOT_EVALUATED",
        signerIdentity: "NOT_EVALUATED",
        checkerRecognition: "NOT_EVALUATED",
        profileRecognition: "NOT_EVALUATED",
      },
      humanReview: { status: "NOT_APPLICABLE" },
      semanticTruth: "NOT_EVALUATED",
      legalEnforceability: "NOT_EVALUATED",
      checks: {
        results: REQUIRED_CHECKS.map((checkId) => ({
          checkId,
          outcome: checks[checkId],
          required: true,
        })),
      },
    },
    coverage: {
      requiredChecks: [...REQUIRED_CHECKS],
      checksEvaluated: 0,
      checksPassed: 0,
      checksFailed: 0,
      checksUnsupported: 3,
      checksNotEvaluated: 0,
      requiredDimensions: ["integrity", "sources", "checks"],
      dimensionsEvaluated: 3,
      full: true,
    },
    limitations: [],
    diagnostics: [],
    // A complete D.5 record, which is what the batch now validates before it
    // compares. An under-filled record is a schema failure, not a quiet witness.
    checks: REQUIRED_CHECKS.map((checkId) => ({
      checkId,
      checkVersion: "1",
      subjectDigests: { package: `sha256:${"5".repeat(64)}` },
      scope: { artifacts: [], sources: [], bindings: 0, entities: 0, edges: 0 },
      checker: { id, version, implementationDigest },
      outcome: checks[checkId],
      // RFC §8.2: one relation-violation-list per record, even when empty.
      witnesses:
        checkId === "pap.check.relation-consistency/1"
          ? [{ type: "relation-violation-list", violations: [] }]
          : [],
      diagnostics: [],
    })),
  };
}

export function executionFor(
  name: VerifierName,
  report: unknown,
  exitCode: number,
): VerifierExecution {
  return {
    name,
    exitCode,
    stdout: JSON.stringify(report),
    stderr: "",
  };
}

export function defaultExecutions(): VerifierExecution[] {
  return VERIFIER_ORDER.map((name) =>
    executionFor(name, reportFor(name), name === "reference" ? 0 : 4),
  );
}

/** Executions whose reports name the supplied package/policy paths. */
export function executionsForPaths(packageDir: string, policyPath: string): VerifierExecution[] {
  return VERIFIER_ORDER.map((name) =>
    executionFor(
      name,
      reportFor(name, { packagePath: packageDir, policyPath }),
      name === "reference" ? 0 : 4,
    ),
  );
}

/**
 * The batch validates reports against Appendix C/D.5 before comparing them, and
 * `assembleBatch` is synchronous. Tests assemble batches directly, so the
 * schemas are compiled once here, at module load, on the same footing as the CLI.
 */
export const validatorsReady: Promise<void> = preloadReportValidators();

export async function assembleValidated(options: AssembleOptions): Promise<BatchOutcome> {
  await validatorsReady;
  return assembleBatch(options);
}

export function optionsWith(executions: readonly VerifierExecution[]): AssembleOptions {
  return {
    now: NOW,
    packageDir: PACKAGE_DIR,
    policyPath: POLICY_PATH,
    manifestText: MANIFEST,
    packageFileDigests: {
      "assurance-package.json": MANIFEST_DIGEST,
      "artifacts/CORE-000.draft.md": `sha256:${"f".repeat(64)}`,
    },
    packageFileTypes: {
      "assurance-package.json": "file",
      "artifacts/CORE-000.draft.md": "file",
    },
    executions,
  };
}

export function replaceExecution(
  executions: readonly VerifierExecution[],
  replaced: VerifierExecution,
): VerifierExecution[] {
  return executions.map((entry) => (entry.name === replaced.name ? replaced : entry));
}
