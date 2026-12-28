/**
 * `bun run pack:research001 --brief <file> --out <dir> [--force]`
 *
 * Validates a RESEARCH-BRIEF-001 record against its registered JSON Schema and
 * emits a minimal, deterministic PAP v0.1 package: the exact brief bytes as the
 * single artifact under `artifacts/`, with only `pap.check.digest-integrity/1`
 * required. The packer never fetches external artifacts and never performs the
 * research itself; a passing PAP only proves the packaged bytes are intact.
 *
 * The schema is registered in `contracts/research-brief-001/contract.json` and
 * lives with the contract instead of under `pap/schemas/`, whose files are the
 * vendored normative PAP Appendix A-D schemas.
 */

import type { Stats } from "node:fs";
import { lstat, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020Module from "ajv/dist/2020.js";
import { artifactDigest, canonicalJson, utf8 } from "./mapping.js";
import { assertOutsideRepository } from "./pack.js";

export const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const RESEARCH_BRIEF_CONTRACT_DIR = path.join(REPO_ROOT, "contracts", "research-brief-001");
export const RESEARCH_BRIEF_CONTRACT_PATH = path.join(RESEARCH_BRIEF_CONTRACT_DIR, "contract.json");
export const RESEARCH_BRIEF_ARTIFACT_PATH = "artifacts/research-brief-001.json";
export const RESEARCH_BRIEF_PACKAGE_ID = "urn:pap:contract-builder:research-brief-001";
/** Keeping only digest-integrity required avoids claiming checks the packer cannot evaluate offline. */
const DIGEST_INTEGRITY_CHECK = "pap.check.digest-integrity/1";
const RFC3339_DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
const URI_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$/;

/** RFC 3339 date-time with real calendar and clock ranges (uppercase T/Z, per PAP). */
function isRfc3339DateTime(value: string): boolean {
  const match = RFC3339_DATE_TIME.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const zone = match[7] ?? "";
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (day < 1 || daysInMonth === undefined || day > daysInMonth) return false;
  if (zone === "Z") return true;
  const offset = /^([+-])(\d{2}):(\d{2})$/.exec(zone);
  if (offset === null) return false;
  const offsetHour = Number(offset[2]);
  const offsetMinute = Number(offset[3]);
  return offsetHour <= 23 && offsetMinute <= 59;
}

interface AjvError {
  readonly instancePath?: string;
  readonly keyword?: string;
  readonly message?: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

interface ValidateFunction {
  (value: unknown): boolean;
  errors?: readonly AjvError[] | null;
}

interface AjvInstance {
  addFormat(name: string, format: RegExp | ((value: string) => boolean)): AjvInstance;
  compile(schema: object): ValidateFunction;
}

const Ajv2020 = Ajv2020Module as unknown as new (options: Record<string, unknown>) => AjvInstance;

export interface ResearchBriefRegistration {
  readonly contract_id: string;
  readonly contract_version: string;
  readonly schema: { readonly id: string; readonly path: string };
}

export interface LoadedResearchBriefSchema {
  readonly registration: ResearchBriefRegistration;
  readonly schema: Record<string, unknown>;
  /** Returns the formatted validation errors; empty when the value is valid. */
  readonly validate: (value: unknown) => readonly string[];
}

export interface PackResearchBriefOptions {
  readonly briefPath: string;
  readonly outDir: string;
  readonly force?: boolean;
}

export interface PackedFile {
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface PackResearchBriefResult {
  readonly outDir: string;
  readonly manifest: Readonly<Record<string, unknown>>;
  readonly files: readonly PackedFile[];
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Read the schema registration and assert it has the fields the producer relies on. */
export async function readResearchBriefRegistration(): Promise<ResearchBriefRegistration> {
  const parsed = JSON.parse(await readFile(RESEARCH_BRIEF_CONTRACT_PATH, "utf8")) as unknown;
  if (
    !isRecord(parsed) ||
    typeof parsed.contract_id !== "string" ||
    typeof parsed.contract_version !== "string" ||
    !isRecord(parsed.schema) ||
    typeof parsed.schema.id !== "string" ||
    typeof parsed.schema.path !== "string"
  ) {
    throw new Error(`invalid RESEARCH-BRIEF-001 registration: ${RESEARCH_BRIEF_CONTRACT_PATH}`);
  }
  return {
    contract_id: parsed.contract_id,
    contract_version: parsed.contract_version,
    schema: { id: parsed.schema.id, path: parsed.schema.path },
  };
}

/** Load the registered schema, compile it with Ajv 2020-12 and return its validator. */
export async function loadResearchBriefSchema(): Promise<LoadedResearchBriefSchema> {
  const registration = await readResearchBriefRegistration();
  const schemaPath = path.join(RESEARCH_BRIEF_CONTRACT_DIR, registration.schema.path);
  const parsed = JSON.parse(await readFile(schemaPath, "utf8")) as unknown;
  if (!isRecord(parsed)) {
    throw new Error(`RESEARCH-BRIEF-001 schema is not a JSON object: ${schemaPath}`);
  }
  if (parsed.$id !== registration.schema.id) {
    throw new Error(
      `RESEARCH-BRIEF-001 schema $id ${String(parsed.$id)} does not match its registration ${registration.schema.id}`,
    );
  }
  const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: true });
  ajv.addFormat("date-time", isRfc3339DateTime);
  ajv.addFormat("uri", URI_PATTERN);
  const validateValue = ajv.compile(parsed);
  return {
    registration,
    schema: parsed,
    validate: (value: unknown): readonly string[] => {
      if (validateValue(value)) return [];
      return (validateValue.errors ?? []).map(formatAjvError);
    },
  };
}

function escapePointerSegment(segment: string): string {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}

function formatAjvError(error: AjvError): string {
  const base = error.instancePath ?? "";
  let pointer = base;
  if (error.keyword === "required") {
    const missing = error.params?.missingProperty;
    if (typeof missing === "string") pointer = `${base}/${escapePointerSegment(missing)}`;
  } else if (error.keyword === "additionalProperties") {
    const additional = error.params?.additionalProperty;
    if (typeof additional === "string") pointer = `${base}/${escapePointerSegment(additional)}`;
  }
  const location = pointer.length === 0 ? "/" : pointer;
  return `${location}: ${error.message ?? "is invalid"}`;
}

export async function readPackageVersion(): Promise<string> {
  const parsed = JSON.parse(
    await readFile(path.join(REPO_ROOT, "package.json"), "utf8"),
  ) as unknown;
  if (!isRecord(parsed) || typeof parsed.version !== "string" || parsed.version.length === 0) {
    throw new Error("package.json does not declare a version");
  }
  return parsed.version;
}

/**
 * Validate a brief value and write the PAP bundle. Invalid input fails before
 * any output directory is created or changed.
 */
export async function packResearchBrief(
  options: PackResearchBriefOptions,
): Promise<PackResearchBriefResult> {
  const outDir = path.resolve(options.outDir);
  assertOutsideRepository(outDir);
  assertNotFilesystemRoot(outDir);

  let briefBytes: Uint8Array;
  try {
    briefBytes = new Uint8Array(await readFile(options.briefPath));
  } catch (error) {
    throw new Error(`cannot read brief ${options.briefPath}: ${messageOf(error)}`);
  }
  let briefValue: unknown;
  try {
    briefValue = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(briefBytes));
  } catch (error) {
    throw new Error(`RESEARCH-BRIEF-001 is not valid JSON: ${messageOf(error)}`);
  }

  const loaded = await loadResearchBriefSchema();
  const errors = loaded.validate(briefValue);
  if (errors.length > 0) {
    throw new Error(`invalid RESEARCH-BRIEF-001: ${errors.join("; ")}`);
  }

  const brief = briefValue as {
    readonly contract_version: string;
    readonly target: { readonly name: string };
  };
  const title = `RESEARCH-BRIEF-001 assurance package for ${brief.target.name}`;
  if (Array.from(title).length > 512) {
    throw new Error(
      "target.name is too long for the PAP package title (maximum 512 characters including the prefix)",
    );
  }
  const producerVersion = await readPackageVersion();
  const manifest = {
    papVersion: "0.1",
    package: {
      id: RESEARCH_BRIEF_PACKAGE_ID,
      title,
      producer: { name: "contract-builder", version: producerVersion },
    },
    subject: {
      projectId: "research-brief-001",
      revision: brief.contract_version,
    },
    artifacts: [
      {
        id: "artifact:research-brief-001",
        path: RESEARCH_BRIEF_ARTIFACT_PATH,
        mediaType: "application/json",
        bytes: briefBytes.length,
        digest: artifactDigest(briefBytes),
      },
    ],
    checkSpecs: [{ id: DIGEST_INTEGRITY_CHECK, version: "1", required: true }],
  };

  const files: PackedFile[] = [
    { path: "assurance-package.json", bytes: utf8(`${canonicalJson(manifest)}\n`) },
    { path: RESEARCH_BRIEF_ARTIFACT_PATH, bytes: briefBytes },
  ].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));

  await prepareOutputDirectory(outDir, options.force === true);
  await mkdir(outDir, { recursive: true });
  for (const file of files) {
    const target = path.join(outDir, file.path);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, file.bytes);
  }
  return { outDir, manifest, files };
}

function assertNotFilesystemRoot(outDir: string): void {
  if (outDir === path.parse(outDir).root) {
    throw new Error(`refusing to use the filesystem root as output directory: ${outDir}`);
  }
}

async function prepareOutputDirectory(outDir: string, force: boolean): Promise<void> {
  let stats: Stats;
  try {
    stats = await lstat(outDir);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return;
    throw new Error(`cannot inspect output directory ${outDir}: ${messageOf(error)}`);
  }
  if (stats.isSymbolicLink()) {
    throw new Error(`refusing to write through a symlink output directory: ${outDir}`);
  }
  if (!stats.isDirectory()) {
    throw new Error(`output path is not a directory: ${outDir}`);
  }
  const entries = await readdir(outDir, { withFileTypes: true });
  if (entries.length === 0) return;
  if (!force) {
    throw new Error(
      `output directory is not empty: ${outDir} (use --force to overwrite the existing bundle)`,
    );
  }

  // Never delete the whole directory: --force may only replace files this
  // packer owns. Refuse foreign entries and symlinks instead of removing them.
  const ownedFiles: string[] = [];
  const unexpected: string[] = [];
  for (const entry of entries) {
    if (entry.name === "assurance-package.json" && entry.isFile()) {
      ownedFiles.push(entry.name);
      continue;
    }
    if (entry.name === "artifacts" && entry.isDirectory()) {
      const children = await readdir(path.join(outDir, "artifacts"), { withFileTypes: true });
      for (const child of children) {
        if (child.name === "research-brief-001.json" && child.isFile()) {
          ownedFiles.push(`artifacts/${child.name}`);
        } else {
          unexpected.push(`artifacts/${child.name}`);
        }
      }
      continue;
    }
    unexpected.push(entry.name);
  }
  if (unexpected.length > 0) {
    throw new Error(
      `refusing to overwrite ${outDir}: unexpected entries not owned by this packer: ${unexpected.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0)).join(", ")}`,
    );
  }
  for (const relative of ownedFiles) {
    await rm(path.join(outDir, relative), { force: true });
  }
}

interface CliOptions {
  readonly briefPath: string;
  readonly outDir: string;
  readonly force: boolean;
  readonly help: boolean;
}

function parseArgs(argv: readonly string[]): CliOptions {
  let briefPath: string | undefined;
  let outDir: string | undefined;
  let force = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      return { briefPath: "", outDir: "", force: false, help: true };
    }
    if (arg === "--force") {
      force = true;
      continue;
    }
    if (arg === "--brief" || arg?.startsWith("--brief=") === true) {
      if (briefPath !== undefined) throw new Error("--brief may be given only once");
      if (arg === undefined) throw new Error("--brief requires a file");
      const value = arg === "--brief" ? argv[++index] : arg.slice("--brief=".length);
      if (value === undefined || value.length === 0) throw new Error("--brief requires a file");
      briefPath = value;
      continue;
    }
    if (arg === "--out" || arg?.startsWith("--out=") === true) {
      if (outDir !== undefined) throw new Error("--out may be given only once");
      if (arg === undefined) throw new Error("--out requires a directory");
      const value = arg === "--out" ? argv[++index] : arg.slice("--out=".length);
      if (value === undefined || value.length === 0) {
        throw new Error("--out requires a directory");
      }
      outDir = value;
      continue;
    }
    throw new Error(`unknown argument: ${String(arg)}`);
  }
  if (briefPath === undefined) throw new Error("--brief is required");
  if (outDir === undefined) throw new Error("--out is required");
  return { briefPath, outDir, force, help: false };
}

async function main(): Promise<void> {
  let options: CliOptions;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`pack:research001: ${messageOf(error)}`);
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    console.log("Usage: bun run pack:research001 --brief <file> --out <dir> [--force]");
    return;
  }
  try {
    const packed = await packResearchBrief({
      briefPath: options.briefPath,
      outDir: options.outDir,
      force: options.force,
    });
    console.log(`Packed RESEARCH-BRIEF-001 PAP package to ${packed.outDir}`);
  } catch (error) {
    console.error(`pack:research001: ${messageOf(error)}`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] === undefined ? "" : path.resolve(process.argv[1]);
if (invokedPath === fileURLToPath(import.meta.url)) {
  void main();
}
