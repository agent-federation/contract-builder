import type { Verdict } from "../data/scenarios";

/**
 * A browser-side reproduction of the algorithm the gateway uses for its
 * append-only audit ledger (src/audit.ts upstream): each record's digest is a
 * SHA-256 over the canonicalized record plus the previous record's digest, so
 * any edit, deletion or reordering inside the history is detectable by
 * recomputing the chain.
 *
 * This mirrors the *rule*; it does not read the gateway's real ledger file.
 */

export const GENESIS = "sha256:0000000000000000000000000000000000000000000000000000000000000000";

/** Key-order-independent serialization, so a digest does not depend on how a
 *  record happened to be written out. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map((item) => stableStringify(item)).join(",") + "]";
  }
  const record = value as Record<string, unknown>;
  return (
    "{" +
    Object.keys(record)
      .sort()
      .map((key) => JSON.stringify(key) + ":" + stableStringify(record[key]))
      .join(",") +
    "}"
  );
}

/** FNV-1a fallback so the walkthrough still renders outside a secure context
 *  (crypto.subtle is unavailable on plain http). Four seeded words give a
 *  128-bit value of the same shape as the real digest. */
function fallbackHex(input: string): string {
  const fnv = (str: string, seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  };
  return [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b]
    .map((seed) => fnv(input, seed))
    .join("");
}

export const hasWebCrypto = (): boolean =>
  typeof globalThis.crypto !== "undefined" &&
  typeof globalThis.crypto.subtle !== "undefined";

export async function sha256Hex(input: string): Promise<string> {
  if (!hasWebCrypto()) return fallbackHex(input);
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface AuditInput {
  seq: number;
  decision: Verdict;
  decisionId: string;
  at: string;
  taskRef: string;
  targetRef: string;
}

export interface AuditRecord extends AuditInput {
  prevDigest: string;
  digest: string;
}

const payloadOf = (input: AuditInput): string =>
  stableStringify({
    seq: input.seq,
    decision: input.decision,
    decisionId: input.decisionId,
    at: input.at,
    taskRef: input.taskRef,
    targetRef: input.targetRef,
  });

async function digestWith(payload: string, prevDigest: string): Promise<string> {
  return "sha256:" + (await sha256Hex(payload + prevDigest));
}

export async function buildChain(inputs: AuditInput[]): Promise<AuditRecord[]> {
  const out: AuditRecord[] = [];
  let prev = GENESIS;
  for (const input of inputs) {
    const digest = await digestWith(payloadOf(input), prev);
    out.push({ ...input, prevDigest: prev, digest });
    prev = digest;
  }
  return out;
}

export interface ChainVerdict {
  ok: boolean;
  firstBadIndex: number | null;
  reason: string | null;
  /** Honest limitation: truncating the newest records leaves a still-valid
   *  prefix, which only an externally pinned head can catch. */
  tailTruncationWatched: boolean;
}

export async function verifyChain(records: AuditRecord[]): Promise<ChainVerdict> {
  let prev = GENESIS;
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    if (record.prevDigest !== prev) {
      return {
        ok: false,
        firstBadIndex: i,
        reason: "record %d: prevDigest does not link to the previous record".replace(
          "%d",
          String(record.seq),
        ),
        tailTruncationWatched: false,
      };
    }
    const expected = await digestWith(payloadOf(record), prev);
    if (expected !== record.digest) {
      return {
        ok: false,
        firstBadIndex: i,
        reason: "record %d: contents no longer match its stored digest".replace(
          "%d",
          String(record.seq),
        ),
        tailTruncationWatched: false,
      };
    }
    prev = record.digest;
  }
  return { ok: true, firstBadIndex: null, reason: null, tailTruncationWatched: false };
}

/** Short display form of a digest — full value stays available in a tooltip. */
export const shortDigest = (value: string): string => {
  const body = value.startsWith("sha256:") ? value.slice(7) : value;
  return `${body.slice(0, 6)}…${body.slice(-4)}`;
};
