/**
 * Validation for the versioned settings. The console runs it while you edit;
 * the server must run the same checks on save and again on publish.
 */

import { taxRuleErrors } from "./tax";
import type { CatalogueData, FinanceData } from "./types";

export function catalogueErrors(c: CatalogueData): string[] {
  const e: string[] = [];
  for (const i of c.items) {
    if (!Number.isInteger(i.price) || i.price < 0) e.push(`${i.name}: enter a price of zero or more.`);
    if (i.sku.startsWith("pkg-") && i.price < c.floor) e.push(`${i.name} is below the floor of ${c.floor / 100} USD a month.`);
    if (!Number.isInteger(i.costBps) || i.costBps < 0 || i.costBps > 10_000) e.push(`${i.name}: cost must be 0% to 100%.`);
  }
  if (!(c.executionsPerIncident > 0)) e.push("Executions per incident must be above zero.");
  if (c.annualDiscountBps < 0 || c.annualDiscountBps > 3000) e.push("The annual prepayment discount must be 0% to 30%.");
  for (const p of c.policy) if (p.threshold !== null && !(p.threshold >= 0)) e.push(`${p.label}: enter a threshold.`);
  return e;
}

export function financeErrors(f: FinanceData): string[] {
  const e = taxRuleErrors(f.tax);
  for (const cur of ["GBP", "EUR"] as const) if (!(f.fx[cur].ratePerUsd > 0)) e.push(`Enter a ${cur} rate.`);
  if (f.fxMaxAgeDays < 1 || f.fxMaxAgeDays > 365) e.push("Rates can be 1 to 365 days old.");
  if (!/^[A-Z]{2,5}$/.test(f.entity.invoicePrefix)) e.push("The invoice prefix is 2 to 5 capital letters.");
  if (!/^\S+@\S+\.\S+$/.test(f.entity.billingEmail)) e.push("The billing email isn't valid.");
  if (!(f.entity.standardTermsDays >= 0 && f.entity.standardTermsDays <= 120)) e.push("Standard terms are 0 to 120 days.");
  const r = f.collections.reminderDays;
  if (r.some((x, i) => !Number.isInteger(x) || x < 1 || (i > 0 && x <= (r[i - 1] ?? 0)))) e.push("Reminder days are whole days after the due date, in increasing order.");
  if (!(f.collections.suspendAfterDays >= Math.max(1, ...r)) || f.collections.suspendAfterDays > 180) e.push("Suspension can be allowed no sooner than the last reminder, and no later than 180 days.");
  return e;
}
