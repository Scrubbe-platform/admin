import type { ISODate } from "./util";

/**
 * The commercial domain: quote to cash for enterprise contracts.
 *
 * Money is integer minor units, percentages are basis points, days are ISO
 * dates. The server owns every record and re-prices with its own copy of the
 * engine; these types are the contract the console and the server share.
 */

export const CURRENCIES = ["USD", "GBP", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];
export type ForeignCurrency = Exclude<Currency, "USD">;

export interface Actor {
  id: string;
  name: string;
}

export interface HistoryEntry {
  at: string;
  by: Actor;
  action: string;
  detail: string;
}

// ── Catalogue ────────────────────────────────────────────────────────────────

export type PackageKey = "launch" | "growth" | "scale" | "enterprise";
export type DeploymentKey = "saas" | "dedicated" | "private" | "vpc";
export type SupportKey = "standard" | "premium" | "always";
export type ModelKey = "managed" | "byok" | "regional";
export type RetentionKey = "r90" | "r365" | "r2555";
export type ServiceKey = "impl" | "onboard" | "migrate" | "train" | "arch" | "custeng";
export type GovernanceKey = "rules" | "playbooks" | "riskappr" | "human" | "audit" | "rbac" | "sso" | "scim" | "iam" | "compliance";
export type AgentKey = "triage" | "investigate" | "rootcause" | "remediate" | "change" | "comms" | "postmortem";
export type BillingFrequency = "annual" | "quarterly" | "monthly";

export interface PackageAllowance {
  incidents: number;
  executions: number;
  concurrency: number;
  /** Paid governance features this package includes at no charge. */
  included: GovernanceKey[];
}

export interface CatalogueItem {
  sku: string;
  category: string;
  name: string;
  unit: string;
  /** List price in USD minor units. Other currencies are converted at the published rate. */
  price: number;
  /** Delivery cost as basis points of the price, for margin. */
  costBps: number;
  allowance?: PackageAllowance;
}

export type AssessmentNumberField = "incidents" | "engineers" | "teams" | "services" | "apps";
export type AssessmentListField = "identity" | "compliance";
export type RuleOutcome = "package" | "governance" | "retention" | "support" | "service";

export interface PricingRule {
  id: string;
  name: string;
  field: AssessmentNumberField | AssessmentListField | "support";
  op: ">" | ">=" | "has" | "is";
  value: number | string;
  then: RuleOutcome;
  to: string;
  enabled: boolean;
}

export type ApprovalLevel = "commercial" | "financial" | "executive";
export const APPROVAL_LEVELS: ApprovalLevel[] = ["commercial", "financial", "executive"];

export interface ApprovalPolicyRule {
  id: string;
  label: string;
  metric: "discount" | "tcv" | "margin" | "deployment" | "custom" | "terms";
  /** Basis points for discount and margin, USD minor units for contract value. */
  threshold: number | null;
  level: ApprovalLevel;
  enabled: boolean;
}

export interface CatalogueData {
  items: CatalogueItem[];
  rules: PricingRule[];
  policy: ApprovalPolicyRule[];
  /** No package can be priced below this, USD minor units a month. */
  floor: number;
  /** Planning ratio used to size agent executions from incident volume. */
  executionsPerIncident: number;
  /** Discount for paying a year in advance. */
  annualDiscountBps: number;
}

/** Catalogue and finance settings are versioned and published by two people. */
export interface Versioned<T> {
  version: number;
  status: "draft" | "pending" | "published";
  effectiveFrom: ISODate | null;
  note: string;
  data: T;
  createdBy: Actor;
  createdAt: string;
  requestedBy: Actor | null;
  requestedAt: string | null;
  publishedBy: Actor | null;
  publishedAt: string | null;
}

export interface VersionedSettings<T> {
  /** Published versions, oldest first. The live one is the latest already in effect. */
  versions: Versioned<T>[];
  draft: Versioned<T> | null;
}

// ── Finance settings ─────────────────────────────────────────────────────────

export type TaxTreatment = "charge" | "reverse" | "none";

export interface TaxRule {
  id: string;
  country: string;
  /** A state or province. A rule with a region beats the country rule. */
  region: string | null;
  name: string;
  rateBps: number;
  treatment: TaxTreatment;
  /**
   * Scrubbe Inc.'s own registration in this jurisdiction. Tax can only be
   * charged under a registration, so a "charge" rule without one is invalid.
   */
  registrationNumber: string | null;
  servicesTaxable: boolean;
  note: string;
}

export interface FxRate {
  /** Units of the currency per 1 USD, × 10,000. 7800 means 0.78. */
  ratePerUsd: number;
  asOf: ISODate;
  source: string;
}

export interface LegalEntity {
  /** Scrubbe Inc. contracts with, invoices and is paid by every customer. */
  legalName: string;
  jurisdiction: string;
  registeredAddress: string;
  taxIds: string[];
  invoicePrefix: string;
  billingEmail: string;
  standardTermsDays: number;
}

export interface FinanceData {
  entity: LegalEntity;
  fx: Record<ForeignCurrency, FxRate>;
  /** Added to converted prices to absorb exchange movement over the term. */
  fxBufferBps: number;
  /** A quotation can't be submitted on a rate older than this. */
  fxMaxAgeDays: number;
  tax: TaxRule[];
  collections: CollectionsPolicy;
}

export interface CollectionsPolicy {
  /** Days after the due date that a reminder goes to accounts payable. */
  reminderDays: number[];
  /** Days overdue after which an administrator may suspend service. */
  suspendAfterDays: number;
}

export interface BankDetails {
  currency: Currency;
  holder: string;
  bankName: string;
  bankAddress: string;
  accountType: string;
  /** ABA routing number (USD). */
  routingNumber: string;
  wireRoutingNumber: string;
  /** UK sort code (GBP). */
  sortCode: string;
  accountNumber: string;
  iban: string;
  swift: string;
}

export interface BankAccount extends BankDetails {
  verifiedBy: Actor;
  verifiedAt: string;
  verifiedHow: string;
}

export interface BankChange {
  id: string;
  currency: Currency;
  proposed: BankDetails;
  previous: BankDetails | null;
  /** How the new details were confirmed, for example a call back to a known number. */
  how: string;
  requestedBy: Actor;
  requestedAt: string;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  decidedBy: Actor | null;
  decidedAt: string | null;
  note: string;
}

// ── Accounts and assessments ─────────────────────────────────────────────────

export type SupportExpectation = "Business hours" | "Extended hours" | "24/7";

export interface Assessment {
  engineers: number;
  teams: number;
  apps: number;
  services: number;
  environments: number;
  providers: string[];
  incidents: number;
  majorIncidents: number;
  growthPct: number;
  deployment: DeploymentKey;
  integrations: string[];
  residency: string;
  identity: string[];
  compliance: string[];
  agents: AgentKey[];
  concurrency: number;
  support: SupportExpectation;
  notes: string;
}

/** A customer or prospect. It is linked to a workspace before its contract starts. */
export interface CommercialAccount {
  id: string;
  /** Short code used in payment references, e.g. TN0007. */
  code: string;
  name: string;
  legalName: string;
  workspace: { id: string; name: string } | null;
  country: string;
  region: string;
  address: string;
  taxId: string;
  industry: string;
  website: string;
  contact: { name: string; title: string; email: string };
  billingEmail: string;
  poRequired: boolean;
  poNumber: string;
  assessment: Assessment;
  createdAt: string;
  createdBy: Actor;
  updatedAt: string;
}

export type AccountInput = Omit<CommercialAccount, "id" | "code" | "workspace" | "assessment" | "createdAt" | "createdBy" | "updatedAt">;

// ── Quotations ───────────────────────────────────────────────────────────────

export interface Adjustment {
  id: string;
  type: "percent" | "fixed_monthly" | "fixed_once";
  /** Basis points for percent, minor units of the quote currency otherwise. */
  value: number;
  reason: string;
}

export interface QuoteConfig {
  package: PackageKey;
  expectedIncidents: number;
  /** Added to the monthly allowance, in steps of 50. */
  extraIncidents: number;
  expectedExecutions: number;
  /** Blocks of 1,000 executions a month. */
  extraExecutionBlocks: number;
  /** Hard monthly stop on executions; 0 for none. */
  executionCap: number;
  extraConcurrency: number;
  agents: AgentKey[];
  model: ModelKey;
  integrations: string[];
  customIntegrations: string[];
  governance: GovernanceKey[];
  retention: RetentionKey;
  deployment: DeploymentKey;
  extraRegions: number;
  residency: string;
  support: SupportKey;
  tam: boolean;
  customSla: boolean;
  slaText: string;
  services: Record<ServiceKey, number>;
  adjustments: Adjustment[];
  billing: BillingFrequency;
  termMonths: number;
  paymentTermsDays: number;
  startDate: ISODate;
  /** One-time fees on the first invoice, or half then and half two months later. */
  oneTimeBilling: "upfront" | "split";
  renewal: "auto" | "manual";
  noticeDays: number;
  currency: Currency;
  specialTerms: string;
  validityDays: number;
}

export interface PriceLine {
  group: string;
  sku: string;
  name: string;
  detail: string;
  qty: number;
  unit: number;
  amount: number;
  recurring: boolean;
  cost: number;
}

export interface ScheduleRow {
  seq: number;
  periodFrom: ISODate;
  periodTo: ISODate;
  issueDate: ISODate;
  dueDate: ISODate;
  months: number;
  recurring: number;
  oneTime: number;
  net: number;
  tax: number;
  gross: number;
}

export interface TaxDecision {
  ok: boolean;
  ruleId: string | null;
  rateBps: number;
  label: string;
  note: string;
  servicesTaxable: boolean;
}

export interface Pricing {
  currency: Currency;
  /** Units of the currency per USD × 10,000, as used; null for USD. */
  fxRate: number | null;
  lines: PriceLine[];
  listMonthly: number;
  annualDiscount: number;
  discretionaryMonthly: number;
  mrr: number;
  arr: number;
  oneTimeList: number;
  oneTimeDiscount: number;
  oneTime: number;
  termMonths: number;
  recurringTotal: number;
  /** Total contract value before tax. */
  tcv: number;
  /** Discretionary discount over the term, as a share of list value. */
  discountBps: number;
  cost: number;
  marginBps: number;
  tax: TaxDecision;
  taxTotal: number;
  total: number;
  schedule: ScheduleRow[];
  allowances: { incidents: number; executions: number; concurrency: number; executionCap: number };
  overageRates: { incident: number; execution: number };
  estimatedMonthlyOverage: number;
  errors: string[];
}

export interface Check {
  id: string;
  ok: boolean;
  label: string;
  detail: string;
  /** "block" stops submission; "warn" is shown to approvers. */
  level: "block" | "warn";
}

export interface ApprovalNeed {
  level: ApprovalLevel;
  reasons: string[];
}

export interface ApprovalStep {
  level: ApprovalLevel | "policy";
  decision: "approved" | "returned" | "rejected" | "withdrawn";
  by: Actor;
  at: string;
  note: string;
}

export type QuoteStatus =
  | "draft"
  | "in_approval"
  | "approved"
  | "returned"
  | "rejected"
  | "issued"
  | "accepted"
  | "declined"
  | "expired"
  | "superseded";

export const AUTHORITY_BASIS = ["Company director or officer", "Board resolution", "Power of attorney", "Delegated authority letter"] as const;

/** The customer signs outside the console; staff record the evidence. */
export interface Acceptance {
  signerName: string;
  signerTitle: string;
  signerEmail: string;
  signedOn: ISODate;
  authorityBasis: (typeof AUTHORITY_BASIS)[number];
  /** E-signature envelope ID or the file reference of the signed copy. */
  documentReference: string;
  recordedBy: Actor;
  recordedAt: string;
}

export type AcceptanceInput = Omit<Acceptance, "recordedBy" | "recordedAt">;

export interface QuoteVersion {
  version: number;
  status: QuoteStatus;
  stage: 1 | 2 | 3 | 4 | 5;
  config: QuoteConfig;
  catalogueVersion: number;
  financeVersion: number;
  /** Re-priced by the server on every save; frozen once submitted. */
  pricing: Pricing;
  accountSnapshot: CommercialAccount | null;
  approvals: ApprovalNeed[];
  steps: ApprovalStep[];
  submittedBy: Actor | null;
  submittedAt: string | null;
  submitComment: string;
  issuedBy: Actor | null;
  issuedAt: ISODate | null;
  expiresAt: ISODate | null;
  acceptance: Acceptance | null;
  declined: { reason: string; at: string; by: Actor } | null;
  revisionReason: string;
  createdAt: string;
}

export type QuoteKind = "new" | "renewal";

export interface Quotation {
  id: string;
  reference: string;
  accountId: string;
  accountName: string;
  kind: QuoteKind;
  /** For a renewal: the contract it continues. */
  renewsContractId: string | null;
  contractId: string | null;
  owner: Actor;
  createdAt: string;
  updatedAt: string;
  versions: QuoteVersion[];
  history: HistoryEntry[];
}

export interface QuotationSummary {
  id: string;
  reference: string;
  accountId: string;
  accountName: string;
  kind: QuoteKind;
  version: number;
  status: QuoteStatus;
  pendingLevel: ApprovalLevel | null;
  currency: Currency;
  mrr: number;
  tcv: number;
  owner: Actor;
  updatedAt: string;
}

// ── Contracts ────────────────────────────────────────────────────────────────

export type ContractStatus = "awaiting_countersignature" | "scheduled" | "active" | "suspended" | "ended";

export type InvoiceState = "scheduled" | "issued" | "part_paid" | "paid" | "void";

export interface ContractInvoice {
  id: string;
  kind: "scheduled" | "overage";
  /** Payment reference, e.g. SCR-TN0007-INV000123. */
  reference: string;
  periodFrom: ISODate;
  periodTo: ISODate;
  issueDate: ISODate;
  dueDate: ISODate;
  net: number;
  tax: number;
  gross: number;
  paid: number;
  state: InvoiceState;
  /** The invoice in Billing once it has been raised. */
  billingInvoiceId: string | null;
}

export interface UsagePeriod {
  /** YYYY-MM */
  month: string;
  incidents: number;
  executions: number;
  peakConcurrency: number;
  status: "open" | "closed";
  closedAt: string | null;
  closedBy: Actor | null;
  allowance: { incidents: number; executions: number } | null;
  overage: { incidents: number; executions: number; amount: number; invoiceId: string | null } | null;
}

export type EntitlementKind = "agent" | "integration" | "governance" | "incidents" | "executions" | "concurrency";

export interface Override {
  id: string;
  kind: EntitlementKind;
  item: string;
  quantity: number;
  days: number;
  reason: string;
  requestedBy: Actor;
  requestedAt: string;
  status: "pending" | "approved" | "rejected" | "revoked";
  decidedBy: Actor | null;
  decidedAt: string | null;
  note: string;
  until: ISODate | null;
}

export interface Milestone {
  name: string;
  doneAt: string | null;
  doneBy: Actor | null;
}

/** What the contract grants, fixed when it is signed. */
export interface Entitlements {
  agents: AgentKey[];
  integrations: string[];
  governance: GovernanceKey[];
  incidents: number;
  executions: number;
  concurrency: number;
  executionCap: number;
  deployment: DeploymentKey;
  support: SupportKey;
  retention: RetentionKey;
}

export interface Contract {
  id: string;
  reference: string;
  accountId: string;
  accountName: string;
  accountCode: string;
  workspace: { id: string; name: string } | null;
  quotationId: string;
  quotationReference: string;
  quoteVersion: number;
  kind: QuoteKind;
  renewsContractId: string | null;
  renewedByContractId: string | null;
  config: QuoteConfig;
  pricing: Pricing;
  entitlements: Entitlements;
  account: CommercialAccount;
  catalogueVersion: number;
  startDate: ISODate;
  endDate: ISODate;
  acceptance: Acceptance;
  countersignature: { by: Actor; at: string } | null;
  /** Delivery work tracked for the customer. Milestones never hold up the start date or billing. */
  milestones: Milestone[];
  invoices: ContractInvoice[];
  suspension: { since: string; by: Actor; reason: string } | null;
  nonRenewal: { at: string; by: Actor; reason: string } | null;
  usage: UsagePeriod[];
  overrides: Override[];
  status: ContractStatus;
  history: HistoryEntry[];
}

export interface ContractSummary {
  id: string;
  reference: string;
  accountId: string;
  accountName: string;
  package: PackageKey;
  currency: Currency;
  mrr: number;
  startDate: ISODate;
  endDate: ISODate;
  status: ContractStatus;
  overdue: number;
  renewalDue: boolean;
  renewedByContractId: string | null;
}

export interface PaymentInstructions {
  invoiceId: string;
  payee: string;
  payeeAddress: string;
  currency: Currency;
  amount: number;
  dueDate: ISODate;
  reference: string;
  /** The reference cut to 18 characters for Bacs and Faster Payments. */
  shortReference: string;
  poNumber: string;
  rails: string;
  bank: BankAccount;
}

// ── Responses ────────────────────────────────────────────────────────────────

export interface QuotationDetail {
  quotation: Quotation;
  /** The account as it is now; a submitted version keeps its own snapshot. */
  account: CommercialAccount;
  /** The catalogue and finance versions the current version is priced on. */
  catalogue: Versioned<CatalogueData>;
  finance: Versioned<FinanceData>;
  latest: { catalogue: number; finance: number };
  verifiedCurrencies: Currency[];
  previousEndDate: ISODate | null;
  checks: Check[];
}

export interface AccountDetail {
  account: CommercialAccount;
  quotations: QuotationSummary[];
  contracts: ContractSummary[];
}

export interface ContractDetail {
  contract: Contract;
  collectionsPolicy: CollectionsPolicy;
  renewalQuotationId: string | null;
}

export interface BankRegister {
  accounts: BankAccount[];
  changes: BankChange[];
}

// ── Approvals inbox ──────────────────────────────────────────────────────────

export type ApprovalKind = "quotation" | "override" | "bank_change" | "finance" | "catalogue" | "countersignature";

export interface ApprovalItem {
  id: string;
  kind: ApprovalKind;
  subjectId: string;
  title: string;
  summary: string;
  level: ApprovalLevel | null;
  requestedBy: Actor;
  requestedAt: string;
  href: string;
}
