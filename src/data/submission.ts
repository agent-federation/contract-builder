/**
 * Judge-facing copy, kept as data so the page and the documents in `docs/`
 * cannot drift apart.
 *
 * Sources (docs volume):
 *  - vs-alternatives.md  §1 (differentiator), §2 (comparison), §3 (what we do not claim), §6 (paste-ready)
 *  - threat-model.md     §5 (residual risk), §7 (full answer to "what could go wrong")
 */

export interface ComparisonRow {
  /** The alternative being compared. */
  approach: string;
  /** What it actually decides. */
  decides: string;
  /** Why it isn't this. */
  whyNot: string;
}

/** The differentiator, in one line — vs-alternatives.md §1. */
export const DIFFERENTIATOR = {
  line: "Policy engines have two outcomes — allow and deny. We have three, and the third is where the humans are.",
  followUp:
    "A required condition that cannot be established is neither a pass nor a failure, and collapsing it into either one is how delegation goes wrong quietly.",
} as const;

export const COMPARISON: ComparisonRow[] = [
  {
    approach: "OPA / Rego, Cedar — policy engines",
    decides: "Evaluate a policy over the facts you supply. Allow / deny.",
    whyNot:
      "Two-valued by design: no third outcome for “unestablishable”. And the facts are inputs, so nothing produces them — no Contract Builder build, no identity binding resolved. We do the work that makes the fact, then decide. OPA also can't cite which tool produced a given fact.",
  },
  {
    approach: "Guardrails / content filters (Guardrails AI, NeMo Guardrails, Llama Guard)",
    decides:
      "Judge text semantics in a prompt or a response — toxicity, jailbreaks, schema of generated text.",
    whyNot:
      "Content safety is orthogonal to delegation soundness. A perfectly polite, perfectly safe message can still declare a payload kind that doesn't fit the target task. These tools have no notion of a task-contract, an identity version binding, or lineage continuity.",
  },
  {
    approach: "LLM-as-judge",
    decides: "Emits a probability with no provenance, non-deterministic across runs.",
    whyNot:
      "An LLM can restate a claim; it cannot establish a fact. It would replace three auditable evidence domains with one opaque number — precisely the thing this project exists to avoid. A model can't run the contract check, and a number can't be audited.",
  },
  {
    approach:
      "LLM routers / proxies / agent frameworks (LiteLLM-style routing, orchestration middleware)",
    decides: "Route and log. Decide where a call goes and record that it happened.",
    whyNot:
      "Routing is not evaluation. A proxy records that the delegation was attempted; it does not tell you whether it was sound before it happened. Our core path makes no network calls — there is nothing to route.",
  },
  {
    approach: "Agent registries / discovery (A2A-style directories)",
    decides: "Answer “does this agent exist and what does it claim?”",
    whyNot:
      "Presence is not trust. A registry that lets an entry describe its own origin and review status has handed the adversary the pen. We expose a registry read (discover_agents) that observes and never promotes — and label such observations supplementary, so they can't flip a decision.",
  },
  {
    approach: "Capability / authorization systems (OAuth scopes, macaroons, Biscuit, UCAN)",
    decides: "Issue authority: a token that is a claim on the target.",
    whyNot:
      "Complementary, not competing — and deliberately so. We issue nothing and nothing transfers: exactly why a verdict of ours can't be replayed against a different delegation, and why we need no revocation story. Use ours to decide, use theirs to authorize.",
  },
  {
    approach: "Tracing / observability (OTel, LangSmith-style pipelines)",
    decides: "Explain after the fact.",
    whyNot:
      "Post-hoc. By the time a trace shows the handoff went wrong, it went wrong. We decide before, on the proposal.",
  },
  {
    approach: "“Write better prompts / add a rule in the orchestrator”",
    decides: "Depends on the discipline of whoever edits the orchestrator.",
    whyNot:
      "No evidence, no named source, no third outcome, no audit trail. Grep-able rules and unverifiable assertions are not a pre-flight check.",
  },
];

/** vs-alternatives.md §6 — paste-ready. */
export const WHAT_THIS_IS_NOT =
  "Not a sandbox, a capability system, a router, a content filter, or a trace pipeline. We issue no authority and invoke no target agent: we answer one question about one proposed delegation, before the handoff, and we name our sources. The layer that enforces is a capability system — and it composes with ours because we hand it an honest decision instead of a token to trust.";

/** vs-alternatives.md §3 — the overlap, named rather than hidden. */
export const NOT_CLAIMING: string[] = [
  "Not more powerful than a policy engine — we are narrower: one question, one delegation, no authority. A policy engine can express far more policy than we can.",
  "Not solving content safety, routing or observability. Those tools do, and we don't try.",
  "Not a reputation or trust-score service, and never will be: a score is the shape of answer we deliberately refuse to give.",
  "We cannot prevent a rogue agent from delegating anyway. We make the decision honest and attributable.",
];

/** threat-model.md §7, verbatim. */
export const WHAT_COULD_GO_WRONG =
  "Anything the adversary declares can be a lie — that is the baseline. What cannot be lied about cheaply is the evidence: a real Contract Builder check on the declared contract, a real UIA identity and lineage operation at pinned revisions, each reported with the tool that produced it. And when a required condition can't be established at all, we don't guess in either direction: we say needs_review, name the check and the source, and hand it to a human.";

export interface ResidualRisk {
  ref: string;
  title: string;
  /** Open risks are flagged loudly — this is a strength, not a footnote. */
  open: boolean;
  state: string;
  body: string;
}

/** threat-model.md §5 — stated, not hidden. */
export const RESIDUAL_RISKS: ResidualRisk[] = [
  {
    ref: "R1",
    title: "Truncation of the newest records",
    open: true,
    state: "open · mitigation not shipped",
    body: "Removing records from the tail of the ledger leaves a valid shorter prefix, and a chain that verifies over whatever remains. Editing a middle record is caught; deleting the newest ones is not caught by recomputation alone, because there is no external reference to the head. Mitigation: an external head anchor — the head digest held somewhere other than the ledger file — so a missing tail fails against the anchor. Until that ships, this is the honest limit.",
  },
  {
    ref: "R2",
    title: "The boundary of the layer",
    open: false,
    state: "stated",
    body: "Because the gateway neither invokes the target nor issues authority, it cannot prevent a rogue agent from delegating anyway. It makes the decision honest and auditable. Prevention belongs to the caller that acts on the verdict.",
  },
  {
    ref: "R3",
    title: "Quality of the pinned sources",
    open: false,
    state: "stated",
    body: "accepted means the Contract Builder and UIA operations we ran came back clean against the declared inputs. If a source is itself wrong, our verdict is wrong in the same direction — but the response names that source, so the error is attributable, not opaque.",
  },
];

export interface ProofStep {
  step: string;
  title: string;
  /** What is actually visible on screen at this step. */
  see: string;
  /** Where the reader goes to watch it happen (internal route). */
  to: string;
}

/** The 90-second path, in the order that shows the most with the least setup. */
export const PROOF_STEPS: ProofStep[] = [
  {
    step: "01",
    title: "Accepted",
    see: "Three required rules, each satisfied by evidence appropriate to it — checks.contract, checks.identity, checks.provenance — and every row carries the name of the tool that produced it.",
    to: "/demo",
  },
  {
    step: "02",
    title: "Rejected",
    see: "Contract Builder's own diagnostic, verbatim: the declared payload kind doesn't match the task input kind. Alongside it, the conformance diff naming the rule that appeared and the field to change.",
    to: "/demo",
  },
  {
    step: "03",
    title: "Needs review",
    see: "No rule violated, one required rule that cannot be established, and the check and source that failed to establish it. A green supplementary observation sits right next to it — and does not flip the verdict.",
    to: "/demo",
  },
  {
    step: "04",
    title: "Break the ledger",
    see: "Edit a recorded verdict, or delete a record. The chain refuses to agree — chain broken at seq N, with the reason. Restore the record and verification comes back, because the chain is recomputed rather than trusted.",
    to: "/demo",
  },
];