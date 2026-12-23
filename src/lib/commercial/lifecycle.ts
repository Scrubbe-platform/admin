import { agentName, governanceName } from "./catalogue";
import type { CollectionsPolicy, Contract, ContractInvoice, ContractStatus, EntitlementKind, Override, UsagePeriod } from "./types";
import { addDays, daysBetween, formatCount, formatDay, monthEnd, monthStart, pad, type ISODate } from "./util";

/**
 * What happens after signature: go-live, collections, usage, entitlements and
 * renewal. The rules the review found broken are fixed here:
 *
 *  - Service starts on the start date once the customer has signed and
 *    Scrubbe has countersigned. Payment never gates go-live; that would
 *    contradict the payment terms the customer was given.
 *  - Non-payment is handled after the fact: reminders, then an administrator
 *    may suspend once an invoice is past the configured number of days
 *    overdue, with a reason. Paying lifts the suspension.
 *  - A renewal starts the day after the old contract ends and has no new
 *    gates, so service never drops on renewal day.
 *  - Delivery milestones (environment ready, implementation) are tracked but
 *    never block billing or the start date.
 *  - Each month's usage is closed and kept. Overage goes on its own invoice
 *    in arrears, in the contract currency, at the rates fixed in the contract.
 */

export const balance = (i: ContractInvoice) => Math.max(0, i.gross - i.paid);

export type InvoiceDisplay = ContractInvoice["state"] | "overdue";

export function invoiceDisplay(i: ContractInvoice, today: ISODate): InvoiceDisplay {
  if ((i.state === "issued" || i.state === "part_paid") && i.dueDate < today) return "overdue";
  return i.state;
}

export function contractStatus(c: Pick<Contract, "countersignature" | "startDate" | "endDate" | "suspension">, today: ISODate): ContractStatus {
  if (!c.countersignature) return "awaiting_countersignature";
  if (today > c.endDate) return "ended";
  if (today < c.startDate) return "scheduled";
  if (c.suspension) return "suspended";
  return "active";
}

/** A service is live for a workspace when its contract is active, or when a renewal continues it without a gap. */
export const inService = (status: ContractStatus) => status === "active";

export interface OverdueInvoice {
  invoice: ContractInvoice;
  daysOverdue: number;
  remindersDue: number[];
}

export interface Collections {
  overdue: OverdueInvoice[];
  overdueAmount: number;
  maxDaysOverdue: number;
  /** Suspension may be applied once any invoice is this far overdue. */
  suspendEligible: boolean;
  /** When the oldest overdue invoice reaches the suspension threshold. */
  eligibleOn: ISODate | null;
}

export function collections(c: Pick<Contract, "invoices">, policy: CollectionsPolicy, today: ISODate): Collections {
  const overdue = c.invoices
    .filter((i) => invoiceDisplay(i, today) === "overdue")
    .map((invoice) => {
      const daysOverdue = daysBetween(invoice.dueDate, today);
      return { invoice, daysOverdue, remindersDue: policy.reminderDays.filter((d) => d <= daysOverdue) };
    })
    .sort((a, b) => b.daysOverdue - a.daysOverdue);
  const oldest = overdue[0];
  const maxDaysOverdue = oldest?.daysOverdue ?? 0;
  return {
    overdue,
    overdueAmount: overdue.reduce((t, o) => t + balance(o.invoice), 0),
    maxDaysOverdue,
    suspendEligible: !!oldest && maxDaysOverdue >= policy.suspendAfterDays,
    eligibleOn: oldest ? addDays(oldest.invoice.dueDate, policy.suspendAfterDays) : null,
  };
}

/** Payment reference: prefix, account code and invoice number. SCR-TN0007-INV000123. */
export const paymentReference = (prefix: string, accountCode: string, invoiceNumber: number) => `${prefix}-${accountCode}-INV${pad(invoiceNumber, 6)}`;

// ── Renewal ──────────────────────────────────────────────────────────────────

export interface RenewalInfo {
  noticeBy: ISODate;
  daysToEnd: number;
  /** Within the notice period plus a month's lead time, and not yet renewed. */
  due: boolean;
  summary: string;
}

export function renewalInfo(c: Pick<Contract, "endDate" | "config" | "nonRenewal" | "renewedByContractId" | "status">, today: ISODate): RenewalInfo {
  const noticeBy = addDays(c.endDate, -c.config.noticeDays);
  const daysToEnd = daysBetween(today, c.endDate);
  const open = c.status !== "ended" && c.status !== "awaiting_countersignature" && !c.renewedByContractId;
  const due = open && !c.nonRenewal && daysToEnd <= c.config.noticeDays + 30;
  let summary: string;
  if (c.renewedByContractId) summary = "Renewed. The new contract starts the day after this one ends.";
  else if (c.nonRenewal) summary = `Not renewing: notice recorded ${formatDay(c.nonRenewal.at.slice(0, 10))}. Service ends ${formatDay(c.endDate)}.`;
  else if (c.config.renewal === "auto")
    summary = `Renews automatically for 12 months from ${formatDay(addDays(c.endDate, 1))} unless notice is given by ${formatDay(noticeBy)}.`;
  else summary = `Ends ${formatDay(c.endDate)} unless a renewal is signed. Notice date ${formatDay(noticeBy)}.`;
  return { noticeBy, daysToEnd, due, summary };
}

// ── Entitlements ─────────────────────────────────────────────────────────────

export const UNIT_KINDS: EntitlementKind[] = ["incidents", "executions", "concurrency"];
export const ENTITLEMENT_KIND_LABEL: Record<EntitlementKind, string> = {
  agent: "Agent",
  integration: "Integration",
  governance: "Governance",
  incidents: "Incidents a month",
  executions: "Agent executions a month",
  concurrency: "Concurrent executions",
};

export function entitlementName(kind: EntitlementKind, item: string): string {
  if (kind === "agent") return agentName(item);
  if (kind === "governance") return governanceName(item);
  if (UNIT_KINDS.includes(kind)) return ENTITLEMENT_KIND_LABEL[kind];
  return item;
}

const overlaps = (o: Override, from: ISODate, to: ISODate) => o.status === "approved" && !!o.until && !!o.decidedAt && o.decidedAt.slice(0, 10) <= to && o.until >= from;

export function liveOverrides(c: Pick<Contract, "overrides">, today: ISODate): Override[] {
  return c.overrides.filter((o) => overlaps(o, today, today));
}

export interface EntitlementDecision {
  ok: boolean;
  why: string;
  overage?: number;
}

/**
 * The single decision point: nothing is allowed unless the contract in force,
 * or an approved override, says so.
 */
export function checkEntitlement(
  c: Pick<Contract, "entitlements" | "overrides" | "status">,
  kind: EntitlementKind,
  item: string,
  quantity: number,
  usedThisMonth: number,
  today: ISODate,
): EntitlementDecision {
  if (c.status !== "active") return { ok: false, why: c.status === "suspended" ? "Service is suspended." : "The contract isn't active." };
  const e = c.entitlements;
  const live = liveOverrides(c, today).filter((o) => o.kind === kind);
  if (!UNIT_KINDS.includes(kind)) {
    const granted = kind === "agent" ? e.agents.includes(item as never) : kind === "governance" ? e.governance.includes(item as never) : e.integrations.includes(item);
    if (granted) return { ok: true, why: "Covered by the contract." };
    const o = live.find((x) => x.item === item);
    return o ? { ok: true, why: `Allowed by override ${o.id} until ${formatDay(o.until)}.` } : { ok: false, why: `${entitlementName(kind, item)} is not in the contract.` };
  }
  const extra = live.reduce((t, o) => t + o.quantity, 0);
  if (kind === "concurrency") {
    const limit = e.concurrency + extra;
    return quantity <= limit ? { ok: true, why: `Within the limit of ${limit}.` } : { ok: false, why: `${quantity} at once is above the limit of ${limit}.` };
  }
  const limit = (kind === "incidents" ? e.incidents : e.executions) + extra;
  const used = usedThisMonth + quantity;
  if (kind === "executions" && e.executionCap && used > Math.max(e.executionCap, e.executions) + extra) {
    return { ok: false, why: `This would pass the hard monthly limit of ${formatCount(Math.max(e.executionCap, e.executions) + extra)}.` };
  }
  if (used <= limit) return { ok: true, why: "Within the monthly allowance." };
  const over = Math.min(quantity, used - limit);
  return { ok: true, overage: over, why: `Allowed. ${formatCount(over)} will be billed as overage.` };
}

// ── Usage and overage ────────────────────────────────────────────────────────

/** The allowance for a month, including unit overrides approved for any part of it. */
export function monthAllowance(c: Pick<Contract, "entitlements" | "overrides">, month: string) {
  const from = monthStart(month);
  const to = monthEnd(month);
  const extra = (kind: EntitlementKind) => c.overrides.filter((o) => o.kind === kind && overlaps(o, from, to)).reduce((t, o) => t + o.quantity, 0);
  return { incidents: c.entitlements.incidents + extra("incidents"), executions: c.entitlements.executions + extra("executions") };
}

export function overageFor(c: Pick<Contract, "entitlements" | "overrides" | "pricing">, period: Pick<UsagePeriod, "month" | "incidents" | "executions">) {
  const allowance = monthAllowance(c, period.month);
  const cap = c.entitlements.executionCap;
  const billableExecutions = cap ? Math.min(period.executions, Math.max(cap, allowance.executions)) : period.executions;
  const incidents = Math.max(0, period.incidents - allowance.incidents);
  const executions = Math.max(0, billableExecutions - allowance.executions);
  return { allowance, incidents, executions, amount: incidents * c.pricing.overageRates.incident + executions * c.pricing.overageRates.execution };
}
