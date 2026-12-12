import type { AuditInput } from "../lib/ledger";

export type Verdict = "accepted" | "rejected" | "needs_review";

export type EvidenceStatus =
  | "ok"
  | "failed"
  | "insufficient"
  | "unavailable"
  | "error"
  | "not_requested"
  | "unknown";

export interface EvidenceCheck {
  id: string;
  domain: string;
  status: EvidenceStatus;
  /** The label the gateway attaches to evidence: which tool produced this check. */
  source: "contract-builder-cli" | "uia-refimpl" | "wellknown-fixture";
  summary: string;
  evidenceRefs: string[];
  /** Upstream diagnostics, preserved verbatim. */
  diagnostics: string[];
  supplementary?: boolean;
}

export interface RuleOutcome {
  rule: string;
  reason: string;
}

export interface ConformanceDelta {
  kind: "rule_appeared" | "rule_cleared" | "rule_unchanged" | "document_missing";
  code: string;
  location: string;
  invocation?: string;
  message: string;
  counts: string;
  baseline: string;
  change: string;
}

export interface Conformance {
  outcome: "compared" | "inconclusive" | "unavailable";
  reason: string;
  baselineRef: string;
  baselineDescription: string;
  conformant: boolean;
  deltas: ConformanceDelta[];
  requestedWith: string;
}

export interface Scenario {
  id: string;
  label: string;
  verdict: Verdict;
  blurb: string;
  request: {
    taskRef: string;
    targetRef: string;
    policyProfile: string;
    invocations: Array<{
      id: string;
      payload_kind: string;
      relations: Record<string, string>;
    }>;
    includeWellknownObservation?: boolean;
  };
  checks: EvidenceCheck[];
  matchedRules: string[];
  unmetRules: RuleOutcome[];
  reasons: string[];
  limitations: string[];
  conformance?: Conformance;
  whyHuman?: string;
}

const OK_CONTRACT: EvidenceCheck = {
  id: "checks.contract",
  domain: "contract",
  status: "ok",
  source: "contract-builder-cli",
  summary:
    "Task-contract project builds and the declared invocation document is consistent with the profile's schemas and rules.",
  evidenceRefs: ["fixtures/contracts/demo-analysis", "invocation.yml#/invocations/0"],
  diagnostics: [],
};

const OK_IDENTITY: EvidenceCheck = {
  id: "checks.identity",
  domain: "identity",
  status: "ok",
  source: "uia-refimpl",
  summary:
    "The presented identity version matches the local target binding exactly.",
  evidenceRefs: ["target:demo.analysis-agent → idv:demo.analysis-agent@1"],
  diagnostics: [],
};

const OK_PROVENANCE: EvidenceCheck = {
  id: "checks.provenance",
  domain: "provenance",
  status: "ok",
  source: "uia-refimpl",
  summary:
    "The required lineage proof holds under the frozen policy. A registered, non-self assessor vouched for the trust-relevant claim.",
  evidenceRefs: [
    "claim:target_binding",
    "claim:lineage_continuity",
    "assess:demo.assessor:1",
  ],
  diagnostics: [],
};

const SUPPLEMENTARY_DISCOVERY: EvidenceCheck = {
  id: "checks.discovery_observation",
  domain: "discovery_observation",
  status: "not_requested",
  source: "wellknown-fixture",
  summary:
    "Optional and supplementary. It never satisfies the identity or provenance rules and never flips the decision.",
  evidenceRefs: [],
  diagnostics: [],
  supplementary: true,
};

export const SCENARIOS: Scenario[] = [
  {
    id: "accepted",
    label: "Accepted",
    verdict: "accepted",
    blurb:
      "Valid contract input, a matching identity binding, and a trusted assessment proof.",
    request: {
      taskRef: "task:demo.analysis",
      targetRef: "target:demo.analysis-agent",
      policyProfile: "demo.strict",
      invocations: [
        {
          id: "INVOKE-001",
          payload_kind: "dataset-ref",
          relations: { target_task: "TASK-ANALYSIS" },
        },
      ],
    },
    checks: [
      OK_CONTRACT,
      OK_IDENTITY,
      OK_PROVENANCE,
      { ...SUPPLEMENTARY_DISCOVERY, status: "not_requested" },
    ],
    matchedRules: [
      "contract — the task-contract project is internally consistent",
      "contract — the invocation document matches the task's input kinds",
      "identity — the presented identity version matches the local binding",
      "provenance — claim:target_binding is established",
      "provenance — claim:lineage_continuity is established",
    ],
    unmetRules: [],
    reasons: [
      "Every required rule (contract, identity, provenance) is satisfied by evidence appropriate to it.",
    ],
    limitations: [
      "No Wellknown observation was requested; discovery context is supplementary and was not used.",
    ],
  },
  {
    id: "rejected",
    label: "Rejected",
    verdict: "rejected",
    blurb:
      "Real Contract Builder diagnostics: the invocation payload kind does not match the task input kind.",
    request: {
      taskRef: "task:demo.analysis",
      targetRef: "target:demo.analysis-agent",
      policyProfile: "demo.strict",
      invocations: [
        {
          id: "INVOKE-001",
          payload_kind: "audio-blob",
          relations: { target_task: "TASK-ANALYSIS" },
        },
      ],
    },
    checks: [
      {
        id: "checks.contract",
        domain: "contract",
        status: "failed",
        source: "contract-builder-cli",
        summary:
          "Contract Builder reported a conformance violation in the declared invocation document.",
        evidenceRefs: ["invocation.yml#/invocations/0"],
        diagnostics: [
          'Invocation "INVOKE-001" payload kind "audio-blob" does not match task input kind "dataset-ref".',
        ],
      },
      OK_IDENTITY,
      OK_PROVENANCE,
    ],
    matchedRules: [
      "identity — the presented identity version matches the local binding",
      "provenance — claim:target_binding is established",
      "provenance — claim:lineage_continuity is established",
    ],
    unmetRules: [
      {
        rule: "contract — the invocation document matches the task's input kinds",
        reason:
          'Invocation "INVOKE-001" payload kind "audio-blob" does not match task input kind "dataset-ref".',
      },
    ],
    reasons: [
      "A required rule is demonstrably violated by Contract Builder's own diagnostics. A violation dominates an unestablishable rule, so the decision is rejected rather than needs_review.",
    ],
    limitations: [
      "Contract Builder checks the declared documents. It says nothing about the runtime behaviour of any agent.",
    ],
    conformance: {
      outcome: "compared",
      reason: "Both runs produced a comparable build result.",
      baselineRef: "task:demo.analysis",
      baselineDescription: "the task's reference example (its own invocation.yml)",
      conformant: false,
      requestedWith: "explain_conformance: true",
      deltas: [
        {
          kind: "rule_appeared",
          code: "demo.invocation.payload-kind-mismatch",
          location: "invocation.yml#/invocations/0",
          invocation: "INVOKE-001",
          message:
            'Invocation "INVOKE-001" payload kind "audio-blob" does not match task input kind "dataset-ref".',
          counts: "baseline 0 code(s) · proposed 1 code(s)",
          baseline: "clean",
          change:
            "This is a rule of the project's CB profile (its validator); change the cited field so the rule holds. See the draft document with CB --no-write before and after the change.",
        },
      ],
    },
  },
  {
    id: "needs_review",
    label: "Needs review",
    verdict: "needs_review",
    blurb:
      "Assessment evidence removed: a fixture-backed Wellknown observation is recorded as supplementary while provenance stays insufficient.",
    request: {
      taskRef: "task:demo.analysis",
      targetRef: "target:demo.analysis-agent-partial",
      policyProfile: "demo.strict",
      invocations: [
        {
          id: "INVOKE-001",
          payload_kind: "dataset-ref",
          relations: { target_task: "TASK-ANALYSIS" },
        },
      ],
      includeWellknownObservation: true,
    },
    checks: [
      OK_CONTRACT,
      {
        ...OK_IDENTITY,
        summary:
          "The presented identity version matches the local target binding exactly.",
        evidenceRefs: ["target:demo.analysis-agent-partial → idv:demo.analysis-agent@1"],
      },
      {
        id: "checks.provenance",
        domain: "provenance",
        status: "insufficient",
        source: "uia-refimpl",
        summary:
          "The required lineage proof cannot be established: no applicable trusted assessment vouches for the trust-relevant claim. Missing evidence is never treated as positive evidence.",
        evidenceRefs: ["claim:lineage_continuity"],
        diagnostics: [
          "claim:lineage_continuity — no applicable trusted assessment (assessor registry: domain:demo.assessor, an unsigned local demo anchor)",
        ],
      },
      {
        id: "checks.discovery_observation",
        domain: "discovery_observation",
        status: "ok",
        source: "wellknown-fixture",
        summary:
          "A fixture-backed observation was recorded — and stayed supplementary. It is context for a human, not evidence about identity or provenance.",
        evidenceRefs: ["fixtures/wellknown/observations.json"],
        diagnostics: [],
        supplementary: true,
      },
    ],
    matchedRules: [
      "contract — the task-contract project is internally consistent",
      "contract — the invocation document matches the task's input kinds",
      "identity — the presented identity version matches the local binding",
    ],
    unmetRules: [
      {
        rule: "provenance — claim:lineage_continuity is established",
        reason:
          "No applicable trusted assessment vouches for the claim, so the required lineage proof is not established.",
      },
    ],
    reasons: [
      "No required rule is violated. One required rule cannot be established, because the assessment evidence it needs is missing. That is needs_review — a meaningful outcome, not a failure.",
    ],
    limitations: [
      "The Wellknown observation is supplementary and cannot satisfy the identity or provenance rules — and it did not here.",
    ],
    whyHuman:
      "The provenance check could not be established, so the gateway refused to guess. The source that could not establish it: uia-refimpl (the pinned UIA library — no applicable trusted assessment). A human can close this: record an operator verdict, which enters the next evaluation as an explicit, source-labelled acceptance record and can raise the provenance rule from insufficient to ok. It never overrides a failed rule.",
  },
];

export const verdictMeta: Record<
  Verdict,
  { label: string; token: string; tone: string; meaning: string }
> = {
  accepted: {
    label: "accepted",
    token: "text-accepted",
    tone: "accepted",
    meaning: "Every required rule is satisfied by evidence appropriate to it.",
  },
  rejected: {
    label: "rejected",
    token: "text-rejected",
    tone: "rejected",
    meaning:
      "A required rule is demonstrably violated. A violation dominates an unestablishable rule.",
  },
  needs_review: {
    label: "needs_review",
    token: "text-review",
    tone: "review",
    meaning:
      "No violation, but a required rule cannot be established. Evidence is missing, unavailable, unevaluable or ambiguous.",
  },
};

export const evidenceDomains = [
    {
    domain: "checks.contract",
    source: "contract-builder-cli",
    proves:
      "Consistency of the declared task-contract project and the declared invocation document against the profile's schemas and rules.",
    neverProves: "Runtime behaviour of any agent.",
  },
  {
    domain: "checks.identity",
    source: "uia-refimpl",
    proves:
      "The presented identity version matches the local target binding.",
    neverProves: "Honesty, or that an agent behaves as it declares.",
  },
  {
    domain: "checks.provenance",
    source: "uia-refimpl",
    proves:
      "The required lineage proof holds under the frozen policy.",
    neverProves: "Semantic truth, or authorization.",
  },
  {
    domain: "checks.discovery_observation",
    source: "wellknown-fixture",
    proves:
      "Operational context about discovery and record control.",
    neverProves: "Identity, safety or authorization — it is supplementary only.",
  },
];

export const boundaries = [
  {
    claim: "No black-box trust score",
    detail:
      "Three separate evidence domains are reported side by side. Evidence is never collapsed into a single number, so a verdict can always be traced to the check that produced it.",
  },
  {
    claim: "No authority is issued",
    detail:
      "The gateway grants no capabilities and produces no transferable authorization. It answers one question about one proposed delegation.",
  },
  {
    claim: "The target agent is never invoked",
    detail:
      "The gateway evaluates a proposal. It does not call, message or wake the target, and the core demo makes no network calls at all.",
  },
  {
    claim: "Registration is not trust",
    detail:
      "A runtime registry cannot declare its own origin or promote itself to reviewed. Entries are capped at needs_review while their evidence is declared rather than verified.",
  },
  {
    claim: "Missing is never positive",
    detail:
      "A condition that cannot be established stays needs_review. It never defaults to ok, and an unchecked claim of authenticity is refused rather than trusted.",
  },
];

const seed: AuditInput[] = [
  {
    seq: 1,
    decision: "accepted",
    decisionId: "a3f0c18d6b25e94f7c0d1a8b3e5629fd1c7a4b90e3d8f2615a9c7e04b2d6318f",
    at: "2026-12-12T09:14:02Z",
    taskRef: "task:demo.analysis",
    targetRef: "target:demo.analysis-agent",
  },
  {
    seq: 2,
    decision: "needs_review",
    decisionId: "7b1e94d0f8a2c6e35d47b9a10c8e2f5634d9a7b0c1e5f2869a3d4b7c0e2f9811",
    at: "2026-12-12T09:31:47Z",
    taskRef: "task:demo.analysis",
    targetRef: "target:demo.analysis-agent-partial",
  },
  {
    seq: 3,
    decision: "rejected",
    decisionId: "c19d4e7a0b3f5628e1a9c7d40b28f6a3e5d9c1b7f0a4628e3d9b5c1a7f0e4236",
    at: "2026-12-12T10:02:19Z",
    taskRef: "task:demo.analysis",
    targetRef: "target:demo.analysis-agent",
  },
  {
    seq: 4,
    decision: "accepted",
    decisionId: "5e2b8a1f9c4d730e6b0a5f8d2c1e4b7a9d3c6f0e8b5a2714c9d3f6a1b8e0c745",
    at: "2026-12-12T10:40:05Z",
    taskRef: "task:demo.review",
    targetRef: "target:demo.analysis-agent",
  },
  {
    seq: 5,
    decision: "needs_review",
    decisionId: "b0d7c2e5a1f49836d7b0c4a8e2f51937d6c3b9a0e7f2d584c1a3e6b9d0f4728",
    at: "2026-12-12T11:07:53Z",
    taskRef: "task:demo.analysis",
    targetRef: "target:demo.analysis-agent-partial",
  },
];

export const LEDGER_SEED = seed;
