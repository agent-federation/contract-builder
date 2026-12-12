import { useCallback, useEffect, useState } from "react";
import { RotateCcw, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import {
  buildChain,
  shortDigest,
  verifyChain,
  type AuditRecord,
  type ChainVerdict,
} from "../lib/ledger";
import { LEDGER_SEED, verdictMeta, type Verdict } from "../data/scenarios";
import { cn } from "./primitives";

const CYCLE: Verdict[] = ["accepted", "needs_review", "rejected"];

const nextVerdict = (current: Verdict): Verdict =>
  CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];

export function LedgerPanel() {
  const [records, setRecords] = useState<AuditRecord[] | null>(null);
  const [verdict, setVerdict] = useState<ChainVerdict | null>(null);
  const [tampered, setTampered] = useState(false);

  const reset = useCallback(() => {
    buildChain(LEDGER_SEED).then((built) => {
      setRecords(built);
      setTampered(false);
    });
  }, []);

  useEffect(() => {
    reset();
  }, [reset]);

  useEffect(() => {
    if (!records) return;
    let alive = true;
    verifyChain(records).then((result) => {
      if (alive) setVerdict(result);
    });
    return () => {
      alive = false;
    };
  }, [records]);

  const editVerdict = (index: number) => {
    setRecords(
      (current) =>
        current?.map((record, i) =>
          i === index ? { ...record, decision: nextVerdict(record.decision) } : record,
        ) ?? null,
    );
    setTampered(true);
  };

  const removeRecord = (index: number) => {
    setRecords((current) => current?.filter((_, i) => i !== index) ?? null);
    setTampered(true);
  };

  const chainOk = verdict?.ok ?? true;
  const badIndex = verdict?.firstBadIndex ?? null;

  return (
    <div className="overflow-hidden rounded-xl border border-hairline/70 bg-surface/70">
      <div className="flex flex-wrap items-center gap-3 border-b border-hairline/60 px-4 py-3">
        <div>
          <h3 className="font-heading text-sm font-semibold tracking-tight text-foreground">
            Audit ledger
          </h3>
          <p className="font-mono text-[11px] text-muted-foreground">
            data/audit-demo.jsonl · append-only
          </p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {tampered ? (
            <button
              type="button"
              onClick={reset}
              className="btn flex cursor-pointer items-center gap-1.5 rounded-md border border-hairline/70 px-2.5 py-1 font-mono text-[11px] text-muted-foreground hover:border-accent hover:text-accent"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Restore ledger
            </button>
          ) : null}

          <span
            role="status"
            aria-live="polite"
            className={cn(
              "flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.12em]",
              chainOk
                ? "border-accepted/40 bg-accepted/10 text-accepted"
                : "border-rejected/50 bg-rejected/10 text-rejected",
            )}
          >
            {chainOk ? (
              <ShieldCheck className="size-3.5" aria-hidden="true" />
            ) : (
              <ShieldAlert className="size-3.5" aria-hidden="true" />
            )}
            chain {chainOk ? "verified" : "broken"}
          </span>
        </div>
      </div>

      {records === null ? (
        <div className="px-4 py-10 text-center text-sm text-muted-foreground">
          Recomputing the chain…
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">
              Seeded audit records with their hash chain, editable so you can watch the chain
              break
            </caption>
            <thead>
              <tr className="border-b border-hairline/60">
                {["seq", "verdict", "decisionId", "prevDigest", "digest", ""].map(
                  (heading, i) => (
                    <th
                      key={heading || `actions-${i}`}
                      scope="col"
                      className="px-4 py-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground"
                    >
                      {heading}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {records.map((record, index) => {
                const meta = verdictMeta[record.decision];
                const isBad = badIndex === index;
                return (
                  <tr
                    key={`${record.seq}-${index}`}
                    className={cn(
                      "border-b border-hairline/40 transition-colors duration-150",
                      isBad ? "bg-rejected/10" : index % 2 === 1 ? "bg-surface-2/40" : "",
                    )}
                  >
                    <td className="px-4 py-2.5 font-mono text-[12.5px] text-foreground">
                      {record.seq}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 font-mono text-[12px]",
                          meta.token,
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            record.decision === "accepted" && "bg-accepted",
                            record.decision === "rejected" && "bg-rejected",
                            record.decision === "needs_review" && "bg-review",
                          )}
                          aria-hidden="true"
                        />
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5" title={record.decisionId}>
                      <span className="font-mono text-[12px] text-muted-foreground">
                        {record.decisionId.slice(0, 8)}…
                      </span>
                    </td>
                    <td className="px-4 py-2.5" title={record.prevDigest}>
                      <span className="font-mono text-[12px] text-muted-foreground/80">
                        {shortDigest(record.prevDigest)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5" title={record.digest}>
                      <span
                        className={cn(
                          "font-mono text-[12px]",
                          isBad ? "text-rejected" : "text-muted-foreground/80",
                        )}
                      >
                        {shortDigest(record.digest)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => editVerdict(index)}
                          className="btn cursor-pointer rounded-md border border-hairline/70 px-2 py-1 font-mono text-[11px] text-muted-foreground hover:border-accent hover:text-accent"
                          aria-label={`Change the verdict recorded at seq ${record.seq}`}
                        >
                          edit
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRecord(index)}
                          className="btn cursor-pointer rounded-md border border-hairline/70 p-1.5 text-muted-foreground hover:border-rejected hover:text-rejected"
                          aria-label={`Delete the record at seq ${record.seq} from the history`}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {records.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="font-heading text-[14.5px] font-semibold tracking-tight text-foreground">
                      An empty ledger.
                    </p>
                    <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-muted-foreground">
                      Nothing has been decided yet — and an empty history verifies trivially. Press
                      <span className="text-foreground"> Restore ledger</span> to bring the seeded
                      records back.
                    </p>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}

      <div className="border-t border-hairline/60 px-4 py-3.5">
        {verdict && !verdict.ok ? (
          <p className="text-[13px] leading-relaxed text-rejected">
            <span className="font-medium">Chain broken at seq {records?.[badIndex ?? 0]?.seq}.</span>{" "}
            {verdict.reason}. Nothing was re-signed for you — this is the recomputation refusing
            to agree with the stored history.
          </p>
        ) : (
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Every record&apos;s digest checks out and each <span className="font-mono">prevDigest</span>{" "}
            links to the one before it. Try <span className="text-foreground">edit</span> or delete a
            record — the chain notices.
          </p>
        )}
        <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground/75">
          The same rule the gateway applies to its own ledger (
          <span className="font-mono">src/audit.ts</span>). One honest limit: dropping the newest
          records leaves a still-valid prefix, which only a head pinned outside the file can catch.
        </p>
      </div>
    </div>
  );
}
