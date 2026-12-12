import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Info,
  ShieldAlert,
} from "lucide-react";
import { EASE_OUT, Eyebrow, Reveal, cn } from "../components/primitives";
import { LedgerPanel } from "../components/LedgerPanel";
import { LIVE_URL } from "../components/chrome";
import {
  SCENARIOS,
  verdictMeta,
  type Conformance,
  type EvidenceCheck,
  type EvidenceStatus,
  type Scenario,
} from "../data/scenarios";
import { sha256Hex, stableStringify } from "../lib/ledger";

const STATUS_TONE: Record<EvidenceStatus, string> = {
  ok: "text-accepted",
  failed: "text-rejected",
  insufficient: "text-review",
  unavailable: "text-review",
  error: "text-rejected",
  not_requested: "text-muted-foreground",
  unknown: "text-muted-foreground",
};

const VERDICT_SURFACE: Record<string, string> = {
  accepted: "border-accepted/45 bg-accepted/10 text-accepted",
  rejected: "border-rejected/50 bg-rejected/10 text-rejected",
  needs_review: "border-review/50 bg-review/10 text-review",
};

function StatusChip({ status }: { status: EvidenceStatus }) {
  return (
    <span
      className={cn(
        "font-mono text-[11px] uppercase tracking-[0.12em]",
        STATUS_TONE[status],
      )}
    >
      {status.replace("_", " ")}
    </span>
  );
}

function CheckRow({ check }: { check: EvidenceCheck }) {
  return (
    <li className="rounded-xl border border-hairline/60 bg-surface/60 p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-mono text-[12.5px] text-foreground">{check.id}</span>
        <StatusChip status={check.status} />
        <span className="ml-auto font-mono text-[11px] text-accent">{check.source}</span>
        {check.supplementary ? (
          <span className="rounded border border-hairline/60 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            supplementary
          </span>
        ) : null}
      </div>

      <p className="mt-3 text-[13.5px] leading-relaxed text-foreground/90">{check.summary}</p>

      {check.evidenceRefs.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {check.evidenceRefs.map((ref) => (
            <span
              key={ref}
              className="rounded border border-hairline/60 bg-surface-2/50 px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
            >
              {ref}
            </span>
          ))}
        </div>
      ) : null}

      {check.diagnostics.length > 0 ? (
        <div className="mt-3 border-l-2 border-hairline pl-3">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
            upstream diagnostics · verbatim
          </p>
          <ul className="mt-1.5 space-y-1">
            {check.diagnostics.map((line) => (
              <li key={line} className="font-mono text-[12px] leading-relaxed text-foreground/80">
                {line}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

function ConformancePanel({ conformance }: { conformance: Conformance }) {
  return (
    <div className="rounded-xl border border-hairline/60 bg-surface/60 p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 className="font-heading text-[15px] font-semibold tracking-tight text-foreground">
          Why it was rejected
        </h3>
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
          outcome: {conformance.outcome}
        </span>
        <span className="ml-auto font-mono text-[11px] text-muted-foreground">
          requested with {conformance.requestedWith}
        </span>
      </div>

      <p className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground">
        Contract Builder's own project ran twice — once with the proposed invocation, once with the
        task's reference example — and the two runs were diffed. {conformance.reason}
      </p>

      <ul className="mt-4 space-y-3">
        {conformance.deltas.map((delta) => (
          <li
            key={`${delta.kind}-${delta.code}`}
            className="rounded-lg border border-hairline/50 bg-surface-2/40 p-3.5"
          >
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="rounded border border-review/50 bg-review/10 px-1.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-review">
                {delta.kind}
              </span>
              <span className="font-mono text-[12.5px] text-foreground">{delta.code}</span>
              <span className="font-mono text-[11.5px] text-muted-foreground">
                {delta.location}
              </span>
            </div>
            <p className="mt-2.5 font-mono text-[12px] leading-relaxed text-foreground/85">
              CB said: {delta.message}
            </p>
            <dl className="mt-2.5 grid gap-1.5 text-[12px] sm:grid-cols-[8rem_1fr]">
              <dt className="font-mono text-muted-foreground">baseline</dt>
              <dd className="text-muted-foreground">{delta.baseline}</dd>
              <dt className="font-mono text-muted-foreground">counts</dt>
              <dd className="font-mono text-muted-foreground">{delta.counts}</dd>
              <dt className="font-mono text-muted-foreground">change</dt>
              <dd className="text-foreground/85">{delta.change}</dd>
            </dl>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground/80">
        The explanation is derived <span className="text-foreground">after</span> the policy and
        never feeds it: the decision, checks and reasons are identical with or without it. A diff
        can never produce an accept.
      </p>
    </div>
  );
}

function DecisionIdBlock({ scenario }: { scenario: Scenario }) {
  const [digest, setDigest] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    setDigest(null);
    const payload = stableStringify({
      request: scenario.request,
      checks: scenario.checks,
      decision: scenario.verdict,
    });
    sha256Hex(payload).then((hex) => {
      if (alive) setDigest("sha256:" + hex);
    });
    return () => {
      alive = false;
    };
  }, [scenario]);

  const copy = async () => {
    if (!digest) return;
    try {
      await navigator.clipboard.writeText(digest);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-xl border border-hairline/60 bg-surface/60 p-4">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
        decisionId · recomputed in your browser
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="break-all font-mono text-[11.5px] leading-relaxed text-foreground/85">
          {digest ?? "computing…"}
        </code>
        <button
          type="button"
          onClick={copy}
          disabled={!digest}
          className="btn ml-auto flex cursor-pointer items-center gap-1.5 rounded-md border border-hairline/70 px-2.5 py-1 font-mono text-[11px] text-muted-foreground hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
          aria-label="Copy the decision id"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="mt-2.5 text-[12px] leading-relaxed text-muted-foreground/80">
        On the gateway this is a sha256 over the canonicalized request, checks and decision — it
        binds a decision to its inputs. Here it is recomputed from the recorded payload, so it
        proves the same shape rather than a byte-identical value.
      </p>
    </div>
  );
}

export default function Demo() {
  const reduce = useReducedMotion();
  const [selectedId, setSelectedId] = useState(SCENARIOS[0].id);
  const scenario = SCENARIOS.find((item) => item.id === selectedId) ?? SCENARIOS[0];
  const meta = verdictMeta[scenario.verdict];

  return (
    <div className="mx-auto w-full max-w-5xl px-5 pb-20 pt-12 md:px-8 md:pt-16">
      <Reveal>
        <Link
          to="/"
          className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-muted-foreground transition-colors duration-150 hover:text-accent"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Overview
        </Link>
      </Reveal>

      <Reveal delay={0.04}>
        <div className="mt-6">
          <Eyebrow>Interactive walkthrough</Eyebrow>
          <h1 className="mt-3 font-heading text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
            Watch a delegation get decided.
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
            Pick a scenario. The verdict, every check, the source that produced it, the policy and
            the upstream diagnostics are the output of{" "}
            <span className="font-mono text-foreground/90">evaluateDelegation</span> — nothing on
            this page decides anything.
          </p>
        </div>
      </Reveal>

      <Reveal delay={0.08}>
        <div className="mt-8 flex items-start gap-2.5 rounded-xl border border-hairline/60 bg-surface/50 p-4">
          <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            These are three recorded evaluations, replayed. The live gateway runs a real Contract
            Builder process and the real UIA library per request —{" "}
            <a
              href={LIVE_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="cursor-pointer text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
            >
              run them for real at gateway.zae.life
            </a>
            .
          </p>
        </div>
      </Reveal>

      {/* Scenario selector */}
      <Reveal delay={0.1}>
        <div
          role="group"
          aria-label="Evaluation scenario"
          className="mt-8 grid gap-3 sm:grid-cols-3"
        >
          {SCENARIOS.map((item) => {
            const itemMeta = verdictMeta[item.verdict];
            const active = item.id === selectedId;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedId(item.id)}
                className={cn(
                  "btn cursor-pointer rounded-xl border p-4 text-left",
                  active
                    ? cn(VERDICT_SURFACE[item.verdict], "shadow-[0_0_0_1px_currentColor_inset]")
                    : "border-hairline/60 bg-surface/50 text-muted-foreground hover:border-accent/60",
                )}
              >
                <span className="font-heading text-[14.5px] font-semibold tracking-tight">
                  {item.label}
                </span>
                <span className="mt-1.5 block text-[12.5px] leading-relaxed opacity-85">
                  {itemMeta.meaning}
                </span>
              </button>
            );
          })}
        </div>
      </Reveal>

      <p role="status" className="sr-only">
        Showing the {meta.label} scenario
      </p>

      {/* Result */}
      <div className="mt-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={scenario.id}
            initial={reduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(10px)" }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0.18 : 0.32, ease: EASE_OUT }}
            className="space-y-8"
          >
            {/* Verdict */}
            <div
              className={cn("rounded-xl border px-5 py-6", VERDICT_SURFACE[scenario.verdict])}
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="font-heading text-3xl font-semibold tracking-tight">
                  {meta.label}
                </span>
                <span className="font-mono text-[11.5px] uppercase tracking-[0.14em] opacity-80">
                  {scenario.request.policyProfile}
                </span>
              </div>
              <ul className="mt-4 space-y-2">
                {scenario.reasons.map((reason) => (
                  <li key={reason} className="text-[13.5px] leading-relaxed opacity-95">
                    {reason}
                  </li>
                ))}
              </ul>
              <dl className="mt-5 grid gap-x-6 gap-y-2 border-t border-hairline/50 pt-4 text-[12px] sm:grid-cols-2">
                <div className="flex gap-2">
                  <dt className="font-mono opacity-70">taskRef</dt>
                  <dd className="font-mono">{scenario.request.taskRef}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="font-mono opacity-70">targetRef</dt>
                  <dd className="font-mono">{scenario.request.targetRef}</dd>
                </div>
              </dl>
            </div>

            {/* Why a human is needed */}
            {scenario.whyHuman ? (
              <div className="flex items-start gap-3 rounded-xl border border-review/50 bg-review/10 p-4">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-review" aria-hidden="true" />
                <div>
                  <h3 className="font-heading text-[14px] font-semibold tracking-tight text-review">
                    Why a human is needed
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/90">
                    {scenario.whyHuman}
                  </p>
                </div>
              </div>
            ) : null}

            {/* Checks */}
            <section aria-labelledby="checks-heading">
              <h2
                id="checks-heading"
                className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground"
              >
                Evidence · one row per check, with the source that produced it
              </h2>
              <ul className="mt-4 space-y-3">
                {scenario.checks.map((check) => (
                  <CheckRow key={check.id} check={check} />
                ))}
              </ul>
            </section>

            {/* Policy */}
            <section aria-labelledby="policy-heading" className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-hairline/60 bg-surface/60 p-4">
                <h2
                  id="policy-heading"
                  className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground"
                >
                  Policy · matched rules
                </h2>
                <ul className="mt-3 space-y-2">
                  {scenario.matchedRules.map((rule) => (
                    <li key={rule} className="flex gap-2 text-[13px] leading-relaxed">
                      <Check
                        className="mt-0.5 size-3.5 shrink-0 text-accepted"
                        aria-hidden="true"
                      />
                      <span className="text-foreground/90">{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-hairline/60 bg-surface/60 p-4">
                <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                  Policy · unmet rules
                </h2>
                {scenario.unmetRules.length === 0 ? (
                  <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
                    None. Every rule the policy requires was satisfied by evidence.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {scenario.unmetRules.map((item) => (
                      <li key={item.rule} className="flex gap-2">
                        <AlertTriangle
                          className={cn(
                            "mt-0.5 size-3.5 shrink-0",
                            scenario.verdict === "rejected" ? "text-rejected" : "text-review",
                          )}
                          aria-hidden="true"
                        />
                        <span>
                          <span className="block text-[13px] leading-relaxed text-foreground/90">
                            {item.rule}
                          </span>
                          <span className="mt-0.5 block text-[12.5px] leading-relaxed text-muted-foreground">
                            {item.reason}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {scenario.conformance ? (
              <ConformancePanel conformance={scenario.conformance} />
            ) : null}

            {/* Limitations */}
            <section aria-labelledby="limits-heading">
              <h2
                id="limits-heading"
                className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground"
              >
                Limitations · stated, not hidden
              </h2>
              <ul className="mt-3 space-y-2">
                {scenario.limitations.map((item) => (
                  <li key={item} className="text-[13px] leading-relaxed text-muted-foreground">
                    {item}
                  </li>
                ))}
              </ul>
            </section>

            <DecisionIdBlock scenario={scenario} />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Audit ledger */}
      <section aria-labelledby="ledger-heading" className="mt-16">
        <Reveal>
          <h2
            id="ledger-heading"
            className="font-heading text-xl font-semibold tracking-tight text-foreground md:text-2xl"
          >
            The audit trail, and what happens when you touch it
          </h2>
          <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-muted-foreground">
            Every decision is appendable to a hash-chained ledger. Seeded records are below — edit a
            verdict or delete a record and watch the chain refuse to agree with you.
          </p>
        </Reveal>
        <div className="mt-6">
          <LedgerPanel />
        </div>
      </section>

      <Reveal>
        <div className="mt-14 flex flex-wrap items-center gap-3">
          <a
            href={LIVE_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="btn flex cursor-pointer items-center gap-2 rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background hover:bg-foreground/90"
          >
            Run these for real
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
          <Link
            to="/"
            className="btn flex cursor-pointer items-center gap-2 rounded-lg border border-hairline/70 px-5 py-2.5 text-sm text-foreground hover:border-accent hover:text-accent"
          >
            Back to overview
          </Link>
        </div>
      </Reveal>
    </div>
  );
}
