import { DEPLOYMENT, governanceName, PACKAGE_LABEL, PACKAGES, PAID_GOVERNANCE, RETENTION, SERVICES, SUPPORT } from "./catalogue";
import { taxFor } from "./tax";
import type {
  ApprovalLevel,
  ApprovalNeed,
  Assessment,
  CatalogueData,
  CatalogueItem,
  Check,
  CommercialAccount,
  Currency,
  Entitlements,
  FinanceData,
  GovernanceKey,
  PackageKey,
  PriceLine,
  Pricing,
  PricingRule,
  QuoteConfig,
  QuoteKind,
  QuoteVersion,
  RetentionKey,
  ScheduleRow,
  ServiceKey,
  SupportKey,
  TaxDecision,
  Versioned,
  VersionedSettings,
} from "./types";
import { APPROVAL_LEVELS } from "./types";
import { addDays, addMonths, bps, daysBetween, formatCount, formatDay, formatMoney, formatPct, ratioBps, round, type ISODate } from "./util";

/**
 * The reference pricing engine. The console runs it for previews; the server
 * runs its own port of it and its result is the one that is stored. Every
 * function here is pure: same input, same answer, no clock unless passed in.
 */

export class CommercialRuleError extends Error {
  override name = "CommercialRuleError";
}

/** The latest published version already in effect on `today`. */
export function liveVersion<T>(settings: VersionedSettings<T>, today: ISODate): Versioned<T> {
  const inForce = settings.versions.filter((v) => v.effectiveFrom !== null && v.effectiveFrom <= today);
  const live = inForce.at(-1) ?? settings.versions[0];
  if (!live) throw new CommercialRuleError("Nothing has been published yet.");
  return live;
}

export function findItem(catalogue: CatalogueData, sku: string): CatalogueItem {
  const found = catalogue.items.find((i) => i.sku === sku);
  if (!found) throw new CommercialRuleError(`The catalogue has no price for ${sku}.`);
  return found;
}

export function allowanceOf(catalogue: CatalogueData, pkg: PackageKey) {
  const a = findItem(catalogue, `pkg-${pkg}`).allowance;
  if (!a) throw new CommercialRuleError(`The ${PACKAGE_LABEL[pkg]} package has no allowance.`);
  return a;
}

/** A catalogue price in `currency`, converted at the published rate plus the buffer. */
export function unitPrice(catalogue: CatalogueData, finance: FinanceData, sku: string, currency: Currency): number {
  const usd = findItem(catalogue, sku).price;
  if (currency === "USD") return usd;
  return round((usd * finance.fx[currency].ratePerUsd * (10_000 + finance.fxBufferBps)) / 100_000_000);
}

export function toUsd(amount: number, currency: Currency, finance: FinanceData): number {
  return currency === "USD" ? amount : round((amount * 10_000) / finance.fx[currency].ratePerUsd);
}

// ── Recommendation ───────────────────────────────────────────────────────────

const tier = (p: string) => PACKAGES.indexOf(p as PackageKey);

export function ruleMatches(rule: PricingRule, a: Assessment): boolean {
  if (!rule.enabled) return false;
  if (rule.op === "has") {
    const list = rule.field === "identity" ? a.identity : rule.field === "compliance" ? a.compliance : [];
    return list.includes(String(rule.value));
  }
  if (rule.op === "is") return rule.field === "support" && a.support === rule.value;
  const field = rule.field as "incidents" | "engineers" | "teams" | "services" | "apps";
  const value = Number(a[field]) || 0;
  return rule.op === ">" ? value > Number(rule.value) : value >= Number(rule.value);
}

export interface PackageOption {
  package: PackageKey;
  allowed: boolean;
  extraIncidents: number;
  extraExecutionBlocks: number;
  extraConcurrency: number;
  paidGovernance: GovernanceKey[];
  /** Monthly cost of covering the need on this package, USD minor units. */
  totalUsd: number;
}

export function fit(a: Assessment, catalogue: CatalogueData) {
  const matched = catalogue.rules.filter((r) => ruleMatches(r, a));
  const minimum = matched.filter((r) => r.then === "package").sort((x, y) => tier(y.to) - tier(x.to))[0] ?? null;
  const need = {
    incidents: Math.max(0, Math.round(a.incidents)),
    executions: Math.max(0, Math.round(a.incidents)) * catalogue.executionsPerIncident,
    concurrency: Math.max(0, Math.round(a.concurrency)),
    governance: matched.filter((r) => r.then === "governance").map((r) => r.to as GovernanceKey),
  };
  const price = (sku: string) => findItem(catalogue, sku).price;
  const options: PackageOption[] = PACKAGES.map((p) => {
    const al = allowanceOf(catalogue, p);
    const extraIncidents = Math.ceil(Math.max(0, need.incidents - al.incidents) / 50) * 50;
    const extraExecutionBlocks = Math.ceil(Math.max(0, need.executions - al.executions) / 1000);
    const extraConcurrency = Math.max(0, need.concurrency - al.concurrency);
    const paidGovernance = need.governance.filter((g) => PAID_GOVERNANCE.includes(g) && !al.included.includes(g));
    const totalUsd =
      price(`pkg-${p}`) +
      extraIncidents * price("inc-extra") +
      extraExecutionBlocks * price("exe-extra") +
      extraConcurrency * price("con-extra") +
      paidGovernance.reduce((t, g) => t + price(`gov-${g}`), 0);
    return { package: p, allowed: tier(p) >= tier(minimum?.to ?? "launch"), extraIncidents, extraExecutionBlocks, extraConcurrency, paidGovernance, totalUsd };
  });
  const best = options.filter((o) => o.allowed).sort((x, y) => x.totalUsd - y.totalUsd || tier(y.package) - tier(x.package))[0];
  if (!best) throw new CommercialRuleError("No package is allowed for this assessment.");
  return { matched, minimum, need, options, best };
}

export interface Recommendation {
  key: string;
  title: string;
  why: string[];
}

function ruleWhy(rule: PricingRule, a: Assessment): string {
  if (rule.op === "has") return `The assessment lists ${rule.value}.`;
  if (rule.op === "is") return `Support expectation: ${rule.value}.`;
  const field = rule.field as "incidents" | "engineers" | "teams" | "services" | "apps";
  return `${rule.name}: ${formatCount(Number(a[field]) || 0)} is ${rule.op === ">" ? "above" : "at least"} ${formatCount(Number(rule.value))} (rule ${rule.id}).`;
}

/**
 * The configuration the assessment calls for, with the reason for each
 * choice. Commercial terms (term, billing, currency, discounts) are kept
 * from `base`; only scope is recommended.
 */
export function recommend(a: Assessment, catalogue: CatalogueData, base: QuoteConfig): { config: QuoteConfig; reasons: Recommendation[] } {
  const f = fit(a, catalogue);
  const al = allowanceOf(catalogue, f.best.package);
  const c: QuoteConfig = {
    ...base,
    package: f.best.package,
    expectedIncidents: f.need.incidents,
    extraIncidents: f.best.extraIncidents,
    expectedExecutions: f.need.executions,
    extraExecutionBlocks: f.best.extraExecutionBlocks,
    extraConcurrency: f.best.extraConcurrency,
    agents: a.agents.length ? [...a.agents] : base.agents,
    integrations: [...a.integrations],
    deployment: a.deployment,
    residency: a.residency || base.residency,
    governance: [...new Set([...base.governance.filter((g) => !PAID_GOVERNANCE.includes(g)), ...f.need.governance])],
    retention: "r90",
    support: "standard",
    services: { impl: 0, onboard: 1, migrate: 0, train: 0, arch: 0, custeng: 0 },
  };
  const reasons: Recommendation[] = [];
  const name = (p: PackageKey) => PACKAGE_LABEL[p];
  const usd = (n: number) => formatMoney(n, "USD", true);

  const pkgWhy: string[] = [];
  if (!f.need.incidents) pkgWhy.push("No incident volume has been entered, so this is the smallest package allowed.");
  if (f.minimum) pkgWhy.push(`${ruleWhy(f.minimum, a)} That makes ${name(f.minimum.to as PackageKey)} the smallest package allowed.`);
  const next = f.options.filter((o) => o.allowed && o.package !== f.best.package).sort((x, y) => x.totalUsd - y.totalUsd)[0];
  pkgWhy.push(`It covers the stated need for ${usd(f.best.totalUsd)} a month${next ? `; ${name(next.package)} would cost ${usd(next.totalUsd)}` : ""}.`);
  reasons.push({ key: "package", title: `${name(f.best.package)} package`, why: pkgWhy });

  reasons.push({
    key: "incidents",
    title: c.extraIncidents ? `${formatCount(c.extraIncidents)} additional incidents a month` : "No additional incidents",
    why: [
      c.extraIncidents
        ? `${formatCount(f.need.incidents)} expected, less ${formatCount(al.incidents)} included, rounded up to the next 50.`
        : `${formatCount(f.need.incidents)} expected is within the ${formatCount(al.incidents)} included.`,
      ...(a.growthPct > 0
        ? [`At ${a.growthPct}% growth about ${formatCount(Math.max(0, Math.ceil(f.need.incidents * (1 + a.growthPct / 100)) - al.incidents - c.extraIncidents))} a month would fall outside the allowance and be billed as overage.`]
        : []),
    ],
  });
  reasons.push({
    key: "executions",
    title: c.extraExecutionBlocks ? `${formatCount(c.extraExecutionBlocks * 1000)} additional agent executions a month` : "No additional agent executions",
    why: [`${formatCount(f.need.incidents)} incidents at ${catalogue.executionsPerIncident} executions each is ${formatCount(f.need.executions)}; ${formatCount(al.executions)} are included.`],
  });
  if (c.extraConcurrency) reasons.push({ key: "concurrency", title: `${c.extraConcurrency} additional concurrent executions`, why: [`${a.concurrency} at once are expected and ${al.concurrency} are included.`] });

  for (const rule of f.matched) {
    if (rule.then === "governance") {
      const g = rule.to as GovernanceKey;
      reasons.push({ key: `gov-${g}`, title: governanceName(g), why: [ruleWhy(rule, a), ...(al.included.includes(g) ? [`Included in ${name(c.package)}.`] : [])] });
    }
    if (rule.then === "retention" && tierOf(RETENTION, rule.to) > tierOf(RETENTION, c.retention)) {
      c.retention = rule.to as RetentionKey;
      reasons.push({ key: "retention", title: `Evidence kept for ${RETENTION[c.retention]}`, why: [ruleWhy(rule, a)] });
    }
    if (rule.then === "support" && tierOf(SUPPORT, rule.to) > tierOf(SUPPORT, c.support)) {
      c.support = rule.to as SupportKey;
      reasons.push({ key: "support", title: SUPPORT[c.support][0], why: [ruleWhy(rule, a)] });
    }
    if (rule.then === "service") {
      c.services[rule.to as ServiceKey] = Math.max(1, c.services[rule.to as ServiceKey]);
      reasons.push({ key: `svc-${rule.to}`, title: SERVICES.find((s) => s[0] === rule.to)?.[1] ?? rule.to, why: [ruleWhy(rule, a)] });
    }
  }
  if (c.package !== "launch") {
    c.services.impl = 1;
    reasons.push({ key: "svc-impl", title: "Implementation", why: [`${name(c.package)} and above are implemented by Scrubbe.`] });
  }
  if (c.deployment !== "saas") reasons.push({ key: "deployment", title: DEPLOYMENT[c.deployment][0], why: [`The customer asked for ${DEPLOYMENT[c.deployment][0].toLowerCase()}. It adds a one-time set-up fee.`] });
  return { config: c, reasons };
}

const tierOf = (labels: Record<string, unknown>, key: string) => Object.keys(labels).indexOf(key);

// ── Pricing ──────────────────────────────────────────────────────────────────

export function price(cfg: QuoteConfig, account: Pick<CommercialAccount, "country" | "region" | "taxId">, catalogue: CatalogueData, finance: FinanceData): Pricing {
  const cur = cfg.currency;
  const lines: PriceLine[] = [];
  const al = allowanceOf(catalogue, cfg.package);
  const P = (sku: string) => unitPrice(catalogue, finance, sku, cur);
  const add = (group: string, sku: string, qty: number, detail = "", recurring = true) => {
    if (!(qty > 0)) return;
    const it = findItem(catalogue, sku);
    const unit = P(sku);
    const amount = unit * qty;
    lines.push({ group, sku, name: it.name, detail, qty, unit, amount, recurring, cost: bps(amount, it.costBps) });
  };

  add("Platform", `pkg-${cfg.package}`, 1, `${formatCount(al.incidents)} incidents, ${formatCount(al.executions)} agent executions, ${al.concurrency} concurrent a month`);
  add("Incidents", "inc-extra", cfg.extraIncidents, "Added to the monthly allowance");
  add("Agents", "exe-extra", cfg.extraExecutionBlocks, "Blocks of 1,000 executions a month");
  add("Agents", "con-extra", cfg.extraConcurrency, "Above the package");
  if (cfg.model === "regional") add("Agents", "model-regional", 1, cfg.residency);
  for (const g of cfg.governance) if (PAID_GOVERNANCE.includes(g) && !al.included.includes(g)) add("Governance", `gov-${g}`, 1);
  if (cfg.retention !== "r90") add("Governance", `ret-${cfg.retention}`, 1);
  if (cfg.deployment !== "saas") {
    add("Deployment", `dep-${cfg.deployment}`, 1, cfg.residency);
    add("Deployment", `set-${cfg.deployment}`, 1, "", false);
  }
  add("Deployment", "dep-region", cfg.extraRegions);
  if (cfg.support !== "standard") add("Support", `sup-${cfg.support}`, 1);
  if (cfg.tam) add("Support", "sup-tam", 1);
  if (cfg.customSla) add("Support", "sup-sla", 1, cfg.slaText);
  for (const [k] of SERVICES) add("Professional services", `svc-${k}`, cfg.services[k] ?? 0, "", false);
  add("Professional services", "svc-customint", cfg.customIntegrations.length, cfg.customIntegrations.join(", "), false);

  const sum = (recurring: boolean, key: "amount" | "cost" = "amount") => lines.filter((l) => l.recurring === recurring).reduce((t, l) => t + l[key], 0);
  const listMonthly = sum(true);
  const oneTimeList = sum(false);
  const annualDiscount = cfg.billing === "annual" ? bps(listMonthly, catalogue.annualDiscountBps) : 0;

  let discretionaryMonthly = 0;
  let oneTimeDiscount = 0;
  for (const adj of cfg.adjustments) {
    if (adj.type === "fixed_once") oneTimeDiscount += adj.value;
    else if (adj.type === "fixed_monthly") discretionaryMonthly += adj.value;
    else discretionaryMonthly += bps(listMonthly, adj.value);
  }

  const errors: string[] = [];
  if (discretionaryMonthly + annualDiscount > listMonthly) errors.push("Discounts are larger than the monthly subtotal.");
  if (oneTimeDiscount > oneTimeList) errors.push("The one-time discount is larger than the one-time fees.");
  if (cfg.adjustments.some((a) => !a.reason.trim())) errors.push("Every adjustment needs a reason.");
  if (cfg.adjustments.some((a) => !(a.value > 0))) errors.push("Every adjustment needs a value above zero.");

  const T = Math.max(1, Math.round(cfg.termMonths));
  const mrr = Math.max(0, listMonthly - annualDiscount - discretionaryMonthly);
  const oneTime = Math.max(0, oneTimeList - oneTimeDiscount);
  const recurringTotal = mrr * T;
  const tcv = recurringTotal + oneTime;
  const listTcv = listMonthly * T + oneTimeList;
  const discount = discretionaryMonthly * T + oneTimeDiscount;
  const cost = sum(true, "cost") * T + sum(false, "cost");
  const tax = taxFor(account, finance);
  const schedule = buildSchedule(cfg, mrr, oneTime, tax);
  const taxTotal = schedule.reduce((t, r) => t + r.tax, 0);

  const allowances = {
    incidents: al.incidents + cfg.extraIncidents,
    executions: al.executions + cfg.extraExecutionBlocks * 1000,
    concurrency: al.concurrency + cfg.extraConcurrency,
    executionCap: cfg.executionCap,
  };
  const overageRates = { incident: P("inc-over"), execution: P("exe-over") };
  const billableExecutions = cfg.executionCap ? Math.min(cfg.expectedExecutions, cfg.executionCap) : cfg.expectedExecutions;

  return {
    currency: cur,
    fxRate: cur === "USD" ? null : finance.fx[cur].ratePerUsd,
    lines,
    listMonthly,
    annualDiscount,
    discretionaryMonthly,
    mrr,
    arr: mrr * 12,
    oneTimeList,
    oneTimeDiscount,
    oneTime,
    termMonths: T,
    recurringTotal,
    tcv,
    discountBps: ratioBps(discount, listTcv),
    cost,
    marginBps: ratioBps(tcv - cost, tcv),
    tax,
    taxTotal,
    total: tcv + taxTotal,
    schedule,
    allowances,
    overageRates,
    estimatedMonthlyOverage:
      Math.max(0, cfg.expectedIncidents - allowances.incidents) * overageRates.incident +
      Math.max(0, billableExecutions - allowances.executions) * overageRates.execution,
    errors,
  };
}

export function taxOn(recurring: number, oneTime: number, tax: TaxDecision): number {
  return bps(recurring + (tax.servicesTaxable ? oneTime : 0), tax.rateBps);
}

/** Invoices in advance for each billing period. The quotation total is the sum of these, so the two can't disagree. */
export function buildSchedule(cfg: QuoteConfig, mrr: number, oneTime: number, tax: TaxDecision): ScheduleRow[] {
  const T = Math.max(1, Math.round(cfg.termMonths));
  const step = cfg.billing === "annual" ? 12 : cfg.billing === "quarterly" ? 3 : 1;
  const rows: Array<Omit<ScheduleRow, "seq" | "net" | "tax" | "gross" | "dueDate">> = [];
  for (let k = 0; k < T; k += step) {
    const n = Math.min(step, T - k);
    const from = addMonths(cfg.startDate, k);
    rows.push({ periodFrom: from, periodTo: addDays(addMonths(cfg.startDate, k + n), -1), issueDate: from, months: n, recurring: mrr * n, oneTime: 0 });
  }
  if (oneTime > 0 && rows[0]) {
    if (cfg.oneTimeBilling === "split") {
      const first = round(oneTime / 2);
      rows[0].oneTime += first;
      const second = addMonths(cfg.startDate, 2);
      const host = rows.find((r) => r.issueDate === second);
      if (host) host.oneTime += oneTime - first;
      else rows.push({ periodFrom: second, periodTo: second, issueDate: second, months: 0, recurring: 0, oneTime: oneTime - first });
    } else {
      rows[0].oneTime += oneTime;
    }
  }
  return rows
    .sort((a, b) => (a.issueDate < b.issueDate ? -1 : a.issueDate > b.issueDate ? 1 : b.months - a.months))
    .map((r, i) => {
      const net = r.recurring + r.oneTime;
      const t = taxOn(r.recurring, r.oneTime, tax);
      return { ...r, seq: i + 1, net, tax: t, gross: net + t, dueDate: addDays(r.issueDate, cfg.paymentTermsDays) };
    });
}

export const contractEnd = (cfg: Pick<QuoteConfig, "startDate" | "termMonths">): ISODate => addDays(addMonths(cfg.startDate, cfg.termMonths), -1);

export function entitlementsOf(cfg: QuoteConfig, pricing: Pricing, catalogue: CatalogueData): Entitlements {
  const al = allowanceOf(catalogue, cfg.package);
  return {
    agents: [...cfg.agents],
    integrations: [...cfg.integrations, ...cfg.customIntegrations],
    governance: [...new Set([...cfg.governance, ...al.included])],
    incidents: pricing.allowances.incidents,
    executions: pricing.allowances.executions,
    concurrency: pricing.allowances.concurrency,
    executionCap: pricing.allowances.executionCap,
    deployment: cfg.deployment,
    support: cfg.support,
    retention: cfg.retention,
  };
}

// ── Validation and approval ──────────────────────────────────────────────────

export function assessmentGaps(account: CommercialAccount): string[] {
  const gaps: string[] = [];
  if (!account.legalName.trim()) gaps.push("Legal name");
  if (!account.address.trim()) gaps.push("Billing address");
  if (!account.country.trim()) gaps.push("Country");
  if (!account.billingEmail.trim()) gaps.push("Invoice email");
  if (!(account.assessment.engineers > 0)) gaps.push("Number of engineers");
  if (!(account.assessment.incidents > 0)) gaps.push("Monthly incident volume");
  return gaps;
}

export interface CheckContext {
  account: CommercialAccount;
  config: QuoteConfig;
  pricing: Pricing;
  catalogue: CatalogueData;
  finance: FinanceData;
  /** Currencies Scrubbe Inc. has a verified bank account in. */
  verifiedCurrencies: Currency[];
  kind: QuoteKind;
  /** For a renewal, the last day of the contract it continues. */
  previousEndDate: ISODate | null;
  /** The day the version was issued, if it has been; checks are then judged as of that day. */
  issuedAt: ISODate | null;
  today: ISODate;
}

export function checks(ctx: CheckContext): Check[] {
  const { account, config: g, pricing: c, catalogue, finance } = ctx;
  const out: Check[] = [];
  const add = (id: string, ok: boolean, label: string, detail: string, level: Check["level"] = "block") => out.push({ id, ok, label, detail, level });
  const asOf = ctx.issuedAt ?? ctx.today;

  const gaps = assessmentGaps(account);
  add("assessment", !gaps.length, "Account and assessment are complete", gaps.length ? `Missing: ${gaps.join(", ")}` : `${account.legalName}, ${account.country}`);
  add("discounts", !c.errors.length, "Discounts are valid and explained", c.errors[0] ?? `Discretionary discount is ${formatPct(c.discountBps)} of list`);
  const pkgUsd = findItem(catalogue, `pkg-${g.package}`).price;
  add("floor", pkgUsd >= catalogue.floor, "Platform price is at or above the floor", `Floor is ${formatMoney(catalogue.floor, "USD")} a month`);
  add("term", g.termMonths >= 1 && g.termMonths <= 60 && Number.isInteger(g.termMonths), "Term is 1 to 60 whole months", `${g.termMonths} months`);
  if (g.billing !== "monthly") {
    const min = g.billing === "annual" ? 12 : 3;
    add("billing", g.termMonths >= min, `${g.billing === "annual" ? "Annual" : "Quarterly"} billing covers at least one period`, `Contract runs for ${g.termMonths} months`);
  }
  add("cap", !g.executionCap || g.executionCap >= c.allowances.executions, "Execution limit covers the paid allowance", g.executionCap ? `Stops at ${formatCount(g.executionCap)}, allowance is ${formatCount(c.allowances.executions)}` : "No hard limit; usage above the allowance is billed as overage");

  if (ctx.kind === "renewal" && ctx.previousEndDate) {
    const expected = addDays(ctx.previousEndDate, 1);
    add("start", g.startDate === expected, "Renewal starts the day after the current contract ends", g.startDate === expected ? `${formatDay(g.startDate)}, no gap in service` : `Should start ${formatDay(expected)}, not ${formatDay(g.startDate)}`);
  } else {
    add("start", g.startDate >= asOf, "Start date is not in the past", formatDay(g.startDate));
  }

  add("tax", c.tax.ok, "Tax treatment is settled", `${c.tax.label}. ${c.tax.note}`);
  if (g.currency !== "USD") {
    const fx = finance.fx[g.currency];
    const age = daysBetween(fx.asOf, asOf);
    add("fx", age <= finance.fxMaxAgeDays, `${g.currency} rate is recent enough`, `${(fx.ratePerUsd / 10_000).toFixed(4)} per USD, ${age} day${age === 1 ? "" : "s"} old, limit ${finance.fxMaxAgeDays}`);
  }
  const banked = ctx.verifiedCurrencies.includes(g.currency);
  add(
    "bank",
    banked,
    `${finance.entity.legalName} can be paid in ${g.currency}`,
    banked
      ? `A verified ${g.currency} account receives the payments`
      : `There is no verified ${g.currency} bank account, so the customer would have nowhere to pay. Quote in ${ctx.verifiedCurrencies.join(" or ") || "a banked currency"}, or have finance add one.`,
  );
  add("payterms", g.paymentTermsDays >= 0 && g.paymentTermsDays <= 120, "Payment terms are 0 to 120 days", `${g.paymentTermsDays} days`);
  const sum = c.schedule.reduce((t, r) => t + r.gross, 0);
  add("schedule", sum === c.total, "Invoices add up to the quotation total", `${c.schedule.length} invoice${c.schedule.length === 1 ? "" : "s"}, ${formatMoney(sum, c.currency)}`);
  if (account.poRequired) add("po", !!account.poNumber.trim(), "Purchase order number recorded", account.poNumber || "The customer needs a PO on every invoice", "warn");
  add("workspace", !!account.workspace, "Linked to a workspace", account.workspace ? account.workspace.name : "Link one before the start date; invoices and entitlements attach to it", "warn");
  return out;
}

export const blocking = (list: Check[]) => list.filter((c) => !c.ok && c.level === "block");

export function nonStandardTerms(cfg: QuoteConfig): string | null {
  if (cfg.specialTerms.trim()) return "Special commercial conditions added";
  if (cfg.paymentTermsDays > 45) return `${cfg.paymentTermsDays} day payment terms`;
  if (cfg.termMonths < 12) return "Contract shorter than 12 months";
  return null;
}

export function approvalsFor(cfg: QuoteConfig, c: Pricing, catalogue: CatalogueData, finance: FinanceData): ApprovalNeed[] {
  const reasons: Array<{ level: ApprovalLevel; why: string }> = [];
  for (const p of catalogue.policy) {
    if (!p.enabled) continue;
    const t = p.threshold ?? 0;
    if (p.metric === "discount" && c.discountBps > t) reasons.push({ level: p.level, why: `Discount of ${formatPct(c.discountBps)} is above ${formatPct(t)}` });
    if (p.metric === "tcv" && toUsd(c.tcv, c.currency, finance) > t) reasons.push({ level: p.level, why: `Contract value is above ${formatMoney(t, "USD", true)}` });
    if (p.metric === "margin" && c.marginBps < t) reasons.push({ level: p.level, why: `Gross margin of ${formatPct(c.marginBps)} is below ${formatPct(t)}` });
    if (p.metric === "deployment" && (cfg.deployment === "private" || cfg.deployment === "vpc")) reasons.push({ level: p.level, why: `${DEPLOYMENT[cfg.deployment][0]} deployment` });
    if (p.metric === "custom" && (cfg.customIntegrations.length > 0 || cfg.services.custeng > 0)) reasons.push({ level: p.level, why: "Includes custom development" });
    if (p.metric === "terms") {
      const why = nonStandardTerms(cfg);
      if (why) reasons.push({ level: p.level, why });
    }
  }
  return APPROVAL_LEVELS.filter((l) => reasons.some((r) => r.level === l)).map((level) => ({ level, reasons: reasons.filter((r) => r.level === level).map((r) => r.why) }));
}

/** Levels approved since the version was last submitted. */
export function approvedLevels(v: QuoteVersion): ApprovalLevel[] {
  const since = v.submittedAt ?? "";
  return v.steps.filter((s) => s.decision === "approved" && s.at >= since && s.level !== "policy").map((s) => s.level as ApprovalLevel);
}

export function pendingLevel(v: QuoteVersion): ApprovalLevel | null {
  if (v.status !== "in_approval") return null;
  const done = approvedLevels(v);
  return v.approvals.map((a) => a.level).find((l) => !done.includes(l)) ?? null;
}

/** Display status: an issued version past its validity has expired. */
export function quoteStatus(v: QuoteVersion, today: ISODate) {
  return v.status === "issued" && v.expiresAt && v.expiresAt < today ? "expired" : v.status;
}

export const EDITABLE_STATUSES = ["draft", "returned"] as const;
export const isEditable = (v: QuoteVersion) => (EDITABLE_STATUSES as readonly string[]).includes(v.status);
