import { Link } from "react-router";
import {
  ArrowRight,
  Ban,
  ExternalLink,
  FileCheck2,
  Fingerprint,
  GitBranch,
  Radio,
  Scale,
  ScrollText,
} from "lucide-react";
import { SiGithub } from "react-icons/si";
import { CodeBlock, Eyebrow, Panel, Reveal, Section, cn } from "../components/primitives";
import { LIVE_URL, REPO_URL } from "../components/chrome";
import { SCENARIOS, boundaries, evidenceDomains, verdictMeta } from "../data/scenarios";

const PREVIEW_ROWS = [
  { domain: "checks.contract", source: "contract-builder-cli" },
  { domain: "checks.identity", source: "uia-refimpl" },
  { domain: "checks.provenance", source: "uia-refimpl" },
];

const PIPELINE = [
  {
    step: "01",
    icon: GitBranch,
    title: "Resolve local references",
    body: "task_ref, target_ref and the policy profile are resolved from checked-in registries. There is no dynamic discovery inside the evaluation path.",
  },
  {
    step: "02",
    icon: FileCheck2,
    title: "Contract check — a real build",
    body: "A real Contract Builder build/check runs the declared task-contract project on a controlled temp workspace and its diagnostics are preserved verbatim.",
  },
  {
    step: "03",
    icon: Fingerprint,
    title: "Identity & lineage — the real library",
    body: "Real UIA operations: boundary validation of the presented records, exact participant/version binding, lineage graph construction and the required proof.",
  },
  {
    step: "04",
    icon: Radio,
    title: "Optional observation",
    body: "A fixture-backed Wellknown discovery read can be attached. It is supplementary context — it never satisfies an identity or provenance rule.",
  },
  {
    step: "05",
    icon: Scale,
    title: "Frozen policy decides",
    body: "The frozen demo.strict policy returns accepted, rejected or needs_review with the matched and unmet rules, the reasons and the source of every check.",
  },
];

const MCP_CONFIG = `{
  "mcpServers": {
    "trust-aware-agent-gateway": {
      "command": "bun",
      "args": ["run", "start"],
      "cwd": "/path/to/trust-aware-agent-gateway"
    }
  }
}`;

const CURL = `curl -s -XPOST localhost:8080/api/evaluate \\
  -H 'content-type: application/json' \\
  -d '{
    "taskRef": "task:demo.analysis",
    "targetRef": "target:demo.analysis-agent",
    "invocations": [
      { "id": "INVOKE-001", "payload_kind": "dataset-ref",
        "relations": { "target_task": "TASK-ANALYSIS" } }
    ],
    "policyProfile": "demo.strict"
  }'`;

function HeroPreview() {
  return (
    <Panel className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-hairline/60 px-4 py-2.5">
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          evaluate_delegation
        </span>
        <span className="font-mono text-[11px] text-muted-foreground/80">demo.strict</span>
      </div>

      <div className="px-4 py-5">
        <div className="flex items-center gap-2.5">
          <span className="size-2 rounded-full bg-accepted" aria-hidden="true" />
          <span className="font-heading text-2xl font-semibold tracking-tight text-accepted">
            accepted
          </span>
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          Every required rule is satisfied by evidence appropriate to it.
        </p>

        <ul className="mt-5 space-y-2">
          {PREVIEW_ROWS.map((row) => (
            <li
              key={row.domain}
              className="flex items-center justify-between gap-3 rounded-lg border border-hairline/50 bg-surface-2/40 px-3 py-2"
            >
              <span className="font-mono text-[12px] text-foreground/90">{row.domain}</span>
              <span className="flex items-center gap-2">
                <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
                  {row.source}
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-accepted">
                  ok
                </span>
              </span>
            </li>
          ))}
        </ul>

        <p className="mt-4 font-mono text-[11px] leading-relaxed text-muted-foreground/75">
          decisionId sha256:4f1a…98c2 · no trust score was produced
        </p>
      </div>
    </Panel>
  );
}

export default function Landing() {
  return (
    <>
      {/* ── Hero ───────────────────────────────────────────────── */}
      <section className="surface-grid hero-glow relative overflow-hidden">
        <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 pb-16 pt-16 md:px-8 md:pb-24 md:pt-24 lg:grid-cols-[1.15fr_1fr] lg:items-center">
          <div>
            <Reveal>
              <Eyebrow>Agent Stack 48 · Track 02 — Tools &amp; toolkits for AI agents</Eyebrow>
            </Reveal>
            <Reveal delay={0.05}>
              <h1 className="mt-5 font-heading text-[34px] font-semibold leading-[1.08] tracking-tight text-foreground sm:text-[44px] lg:text-[52px]">
                A pre-flight check your agent calls before it hands work to another agent.
              </h1>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-muted-foreground md:text-base">
                Trust-aware Agent Gateway is an MCP tool that evaluates a proposed delegation and
                returns <span className="text-foreground">accepted</span>,{" "}
                <span className="text-foreground">rejected</span> or{" "}
                <span className="text-foreground">needs_review</span> with source-labelled
                evidence — never a black-box trust score. It never invokes the target agent and
                never issues authority.
              </p>
            </Reveal>

            <Reveal delay={0.15}>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/demo"
                  className="btn flex cursor-pointer items-center gap-2 rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background hover:bg-foreground/90"
                >
                  Run the walkthrough
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="btn flex cursor-pointer items-center gap-2 rounded-lg border border-hairline/70 px-5 py-2.5 text-sm text-foreground hover:border-accent hover:text-accent"
                >
                  <SiGithub className="size-4" aria-hidden="true" />
                  Repository
                </a>
                <a
                  href={LIVE_URL}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex cursor-pointer items-center gap-1.5 px-1 py-2.5 text-sm text-muted-foreground transition-colors duration-150 hover:text-accent"
                >
                  Live hosted demo
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </div>
            </Reveal>

            <Reveal delay={0.2}>
              <dl className="mt-12 grid max-w-lg grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
                {[
                  ["3", "evidence domains"],
                  ["0", "trust scores"],
                  ["2", "MCP tools"],
                  ["sha256", "audit chain"],
                ].map(([value, label]) => (
                  <div key={label}>
                    <dt className="font-heading text-xl font-semibold text-foreground">
                      {value}
                    </dt>
                    <dd className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                      {label}
                    </dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>

          <Reveal delay={0.15} className="lg:pl-4">
            <HeroPreview />
          </Reveal>
        </div>
      </section>

      {/* ── Three decisions ────────────────────────────────────── */}
      <Section
        id="decisions"
        eyebrow="One tool, three outcomes"
        title="Three decisions, and each one explains itself"
        lead="There is no fourth outcome and no confidence threshold to tune. A missing rule is never quietly read as a satisfied one."
      >
        <div className="grid gap-4 md:grid-cols-3">
          {SCENARIOS.map((scenario, index) => {
            const meta = verdictMeta[scenario.verdict];
            return (
              <Reveal key={scenario.id} delay={index * 0.06}>
                <Link to="/demo" className="block cursor-pointer">
                  <Panel className="lift h-full p-5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-2 rounded-md border px-2.5 py-1 font-mono text-[11.5px] uppercase tracking-[0.12em]",
                        scenario.verdict === "accepted" &&
                          "border-accepted/40 bg-accepted/10 text-accepted",
                        scenario.verdict === "rejected" &&
                          "border-rejected/45 bg-rejected/10 text-rejected",
                        scenario.verdict === "needs_review" &&
                          "border-review/45 bg-review/10 text-review",
                      )}
                    >
                      {meta.label}
                    </span>
                    <p className="mt-4 text-[14px] leading-relaxed text-foreground/90">
                      {scenario.blurb}
                    </p>
                    <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
                      {meta.meaning}
                    </p>
                  </Panel>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </Section>

      {/* ── How it works ───────────────────────────────────────── */}
      <Section
        id="how"
        eyebrow="Pipeline"
        title="A real engine and a real library, in five steps"
        lead="Every step is a genuine run — a Contract Builder build and UIA library operations in pinned revisions — not a re-implementation that merely looks like one."
      >
        <ol className="grid gap-4 lg:grid-cols-5">
          {PIPELINE.map((item, index) => (
            <Reveal key={item.step} delay={index * 0.05}>
              <li className="h-full rounded-xl border border-hairline/60 bg-surface/60 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground">
                    {item.step}
                  </span>
                  <item.icon className="size-4 text-accent" aria-hidden="true" />
                </div>
                <h3 className="mt-4 font-heading text-[15px] font-semibold leading-snug tracking-tight text-foreground">
                  {item.title}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                  {item.body}
                </p>
              </li>
            </Reveal>
          ))}
        </ol>
      </Section>

      {/* ── Evidence domains ───────────────────────────────────── */}
      <Section
        id="evidence"
        eyebrow="Evidence"
        title="What each check can prove — and what it never can"
        lead="Each check carries the label of the tool that produced it, its adapter revision and the upstream diagnostics verbatim. A verdict is only as strong as the evidence under it."
      >
        <Reveal>
          <div className="overflow-x-auto rounded-xl border border-hairline/70 bg-surface/60">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">
                Evidence domains, their sources, what they prove and what they never prove
              </caption>
              <thead>
                <tr className="border-b border-hairline/60">
                  {["check", "source", "what it proves", "what it never proves"].map(
                    (heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className="px-4 py-3 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground"
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {evidenceDomains.map((row, index) => (
                  <tr
                    key={row.domain}
                    className={cn(
                      "border-b border-hairline/40",
                      index % 2 === 1 && "bg-surface-2/40",
                    )}
                  >
                    <td className="px-4 py-4 align-top font-mono text-[12.5px] text-foreground">
                      {row.domain}
                    </td>
                    <td className="px-4 py-4 align-top font-mono text-[12px] text-accent">
                      {row.source}
                    </td>
                    <td className="px-4 py-4 align-top text-[13px] leading-relaxed text-foreground/90">
                      {row.proves}
                    </td>
                    <td className="px-4 py-4 align-top text-[13px] leading-relaxed text-muted-foreground">
                      {row.neverProves}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>
      </Section>

      {/* ── Boundaries / innovation ────────────────────────────── */}
      <Section
        id="boundaries"
        eyebrow="The claim"
        title="Trust-aware, not trust-scored"
        lead="The interesting decision in this project is a refusal: to not collapse three kinds of evidence into one number, and to say needs_review instead of guessing."
      >
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {boundaries.map((item, index) => (
            <Reveal key={item.claim} delay={index * 0.05}>
              <div className="lift h-full rounded-xl border border-hairline/60 bg-surface/60 p-5 hover:border-accent">
                <Ban className="size-4 text-review" aria-hidden="true" />
                <h3 className="mt-4 font-heading text-[15px] font-semibold tracking-tight text-foreground">
                  {item.claim}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                  {item.detail}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* ── Use it from an agent ───────────────────────────────── */}
      <Section
        id="use"
        eyebrow="Integration"
        title="Use it from an agent, a workflow, or a script"
        lead="The same orchestrator is behind all three surfaces. The MCP tool is the primary one; evaluate_delegation accepts explain_conformance: true to attach the contract-conformance diff."
      >
        <div className="grid gap-5 lg:grid-cols-2">
          <Reveal>
            <div>
              <p className="mb-3 flex items-center gap-2 text-[13px] text-muted-foreground">
                <ScrollText className="size-4 text-accent" aria-hidden="true" />
                MCP server over stdio — <span className="font-mono">bun run start</span>
              </p>
              <CodeBlock code={MCP_CONFIG} label="mcp.json" />
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                Tool surface: <span className="font-mono">evaluate_delegation</span> plus the
                read-only <span className="font-mono">discover_agents</span>. A stdio server needs
                its pinned sibling checkouts, so the published container image is the
                one-command path.
              </p>
            </div>
          </Reveal>
          <Reveal delay={0.06}>
            <div>
              <p className="mb-3 flex items-center gap-2 text-[13px] text-muted-foreground">
                <Scale className="size-4 text-accent" aria-hidden="true" />
                HTTP API — <span className="font-mono">POST /api/evaluate</span>
              </p>
              <CodeBlock code={CURL} label="shell" />
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                Unknown fields are rejected, the body is capped, the evaluation is time-boxed, and
                a crash is a 503 — never an accept.
              </p>
            </div>
          </Reveal>
        </div>
      </Section>

      {/* ── Closing CTA ────────────────────────────────────────── */}
      <section className="border-t border-hairline/60">
        <div className="mx-auto w-full max-w-6xl px-5 py-20 md:px-8 md:py-28">
          <Reveal>
            <div className="surface-grid relative overflow-hidden rounded-2xl border border-hairline/70 bg-surface/60 px-6 py-12 text-center md:px-16 md:py-16">
              <div className="hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
              <div className="relative">
                <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
                  See all three outcomes decided.
                </h2>
                <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
                  The walkthrough replays three real evaluations — the verdict, every check, its
                  source, the policy and the audit chain — and lets you break the ledger yourself.
                </p>
                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    to="/demo"
                    className="btn flex cursor-pointer items-center gap-2 rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background hover:bg-foreground/90"
                  >
                    Run the walkthrough
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                  <a
                    href={LIVE_URL}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="btn flex cursor-pointer items-center gap-2 rounded-lg border border-hairline/70 px-5 py-2.5 text-sm text-foreground hover:border-accent hover:text-accent"
                  >
                    Live gateway
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
