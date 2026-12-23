import type {
  AgentKey,
  Assessment,
  DeploymentKey,
  GovernanceKey,
  ModelKey,
  PackageKey,
  PricingRule,
  QuoteConfig,
  RetentionKey,
  ServiceKey,
  SupportKey,
} from "./types";
import { addDays, type ISODate } from "./util";

// ── Labels ───────────────────────────────────────────────────────────────────

export const PACKAGES: PackageKey[] = ["launch", "growth", "scale", "enterprise"];
export const PACKAGE_LABEL: Record<PackageKey, string> = { launch: "Launch", growth: "Growth", scale: "Scale", enterprise: "Enterprise" };

export const AGENTS: Array<[AgentKey, string, string]> = [
  ["triage", "Triage agent", "Classifies and routes new incidents"],
  ["investigate", "Investigation agent", "Correlates logs, metrics and traces"],
  ["rootcause", "Root cause agent", "Ranks probable causes with evidence"],
  ["remediate", "Remediation agent", "Proposes and runs approved playbooks"],
  ["change", "Change risk agent", "Scores deployments before release"],
  ["comms", "Communications agent", "Drafts stakeholder and status updates"],
  ["postmortem", "Post-incident agent", "Assembles timelines and reviews"],
];

export const INTEGRATIONS = [
  "GitHub", "GitLab", "AWS", "Azure", "Google Cloud", "Datadog", "Grafana", "Prometheus",
  "PagerDuty", "Slack", "Microsoft Teams", "Jira", "Kubernetes", "Argo CD", "New Relic", "Splunk",
];

export const GOVERNANCE: Array<[GovernanceKey, string]> = [
  ["rules", "Operational rules"],
  ["playbooks", "Versioned playbooks"],
  ["riskappr", "Risk-based approvals"],
  ["human", "Human approval workflows"],
  ["audit", "Audit history"],
  ["rbac", "Role-based access control"],
  ["sso", "SSO"],
  ["scim", "SCIM provisioning"],
  ["iam", "Advanced IAM"],
  ["compliance", "Compliance reporting"],
];

/** Governance features that cost extra, unless the package includes them. */
export const PAID_GOVERNANCE: GovernanceKey[] = ["sso", "scim", "iam", "compliance"];

export const DEPLOYMENT: Record<DeploymentKey, [string, string]> = {
  saas: ["Standard SaaS", "Shared multi-tenant platform"],
  dedicated: ["Dedicated tenant environment", "Isolated compute and storage, run by Scrubbe"],
  private: ["Private cloud", "Single-customer cloud account, run by Scrubbe"],
  vpc: ["Customer-controlled VPC", "Runs in the customer's account under their controls"],
};

export const SUPPORT: Record<SupportKey, [string, string]> = {
  standard: ["Standard support", "Business hours, next working day response"],
  premium: ["Premium support", "Extended hours, 4 hour response"],
  always: ["24/7 support", "Round the clock, 1 hour critical response"],
};

export const MODELS: Record<ModelKey, string> = {
  managed: "Scrubbe-managed models",
  byok: "Customer's own provider account",
  regional: "Dedicated regional model endpoint",
};

export const RETENTION: Record<RetentionKey, string> = { r90: "90 days", r365: "1 year", r2555: "7 years" };

export const SERVICES: Array<[ServiceKey, string, string]> = [
  ["impl", "Implementation", "fixed"],
  ["onboard", "Onboarding", "fixed"],
  ["migrate", "Migration", "fixed"],
  ["train", "Training", "per day"],
  ["arch", "Architecture assessment", "fixed"],
  ["custeng", "Custom engineering", "per day"],
];

export const IDENTITY_OPTIONS = ["SSO", "SCIM", "Advanced IAM"];
export const COMPLIANCE_OPTIONS = ["ISO 27001", "SOC 2", "PCI DSS", "DORA", "HIPAA"];
export const PROVIDER_OPTIONS = ["AWS", "Azure", "Google Cloud", "On-premises"];

export const COUNTRIES = [
  "United States", "United Kingdom", "Ireland", "Germany", "France", "Netherlands", "Norway", "Nigeria", "Canada", "Australia",
];

export const ASSESSMENT_FIELD_LABEL: Record<PricingRule["field"], string> = {
  incidents: "Monthly incidents",
  engineers: "Engineers",
  teams: "Engineering teams",
  services: "Production services",
  apps: "Applications",
  identity: "Identity requirement",
  compliance: "Compliance requirement",
  support: "Support expectation",
};

export const agentName = (key: string) => AGENTS.find((a) => a[0] === key)?.[1] ?? key;
export const governanceName = (key: string) => GOVERNANCE.find((g) => g[0] === key)?.[1] ?? key;

// ── Starting points ──────────────────────────────────────────────────────────
// What the server starts a new account's assessment and a new quotation from,
// before recommend() adjusts the quotation to the assessment.

export function blankAssessment(): Assessment {
  return {
    engineers: 0, teams: 0, apps: 0, services: 0, environments: 0, providers: [], incidents: 0, majorIncidents: 0, growthPct: 0,
    deployment: "saas", integrations: [], residency: "United States", identity: [], compliance: [], agents: ["triage", "investigate"],
    concurrency: 0, support: "Business hours", notes: "",
  };
}

export function baseConfig(today: ISODate): QuoteConfig {
  return {
    package: "launch", expectedIncidents: 0, extraIncidents: 0, expectedExecutions: 0, extraExecutionBlocks: 0, executionCap: 0, extraConcurrency: 0,
    agents: ["triage", "investigate"], model: "managed", integrations: [], customIntegrations: [], governance: ["rules", "playbooks", "human", "audit", "rbac"],
    retention: "r90", deployment: "saas", extraRegions: 0, residency: "United States", support: "standard", tam: false, customSla: false, slaText: "",
    services: { impl: 0, onboard: 0, migrate: 0, train: 0, arch: 0, custeng: 0 },
    adjustments: [], billing: "annual", termMonths: 12, paymentTermsDays: 30, startDate: addDays(today, 30), oneTimeBilling: "upfront",
    renewal: "auto", noticeDays: 90, currency: "USD", specialTerms: "", validityDays: 30,
  };
}
