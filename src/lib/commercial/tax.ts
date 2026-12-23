import type { CommercialAccount, FinanceData, TaxDecision, TaxRule } from "./types";
import { formatPct } from "./util";

/**
 * Tax is decided by the customer's country (and state, where a state rule
 * exists) against Scrubbe Inc.'s own registrations.
 *
 *  - "charge" needs Scrubbe's registration number in that jurisdiction.
 *    Without one, Scrubbe has no right to charge the tax, so the quotation is
 *    blocked until finance records it.
 *  - "reverse" needs a valid business tax ID for the customer. Without one the
 *    quotation is blocked: charging another country's VAT under no
 *    registration would be wrong, and silently charging nothing would be too.
 *  - "none" charges nothing and says why.
 */

const TAX_ID_FORMAT: Record<string, RegExp> = {
  "United Kingdom": /^GB(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/,
  Germany: /^DE\d{9}$/,
  Ireland: /^IE[0-9A-Z+*]{8,9}$/,
  France: /^FR[0-9A-Z]{2}\d{9}$/,
  Netherlands: /^NL\d{9}B\d{2}$/,
  Norway: /^(NO)?\d{9}(MVA)?$/,
  Australia: /^\d{11}$/,
  Canada: /^\d{9}(RT\d{4})?$/,
};

export const TAX_ID_HINT: Record<string, string> = {
  "United Kingdom": "GB followed by 9 or 12 digits",
  Germany: "DE followed by 9 digits",
  Ireland: "IE followed by 8 or 9 characters",
  France: "FR, 2 characters, then 9 digits",
  Netherlands: "NL, 9 digits, B, 2 digits",
  Norway: "9 digits, optionally NO…MVA",
  Australia: "ABN, 11 digits",
  Canada: "Business number, 9 digits",
};

export const normaliseTaxId = (value: string) => value.replace(/[\s.-]/g, "").toUpperCase();

export function taxIdValid(country: string, value: string): boolean {
  const id = normaliseTaxId(value);
  if (!id) return false;
  const format = TAX_ID_FORMAT[country];
  return format ? format.test(id) : id.length >= 5;
}

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

export function findTaxRule(account: Pick<CommercialAccount, "country" | "region">, rules: TaxRule[]): TaxRule | undefined {
  const regional = account.region ? rules.find((r) => same(r.country, account.country) && r.region && same(r.region, account.region)) : undefined;
  return regional ?? rules.find((r) => same(r.country, account.country) && !r.region);
}

export function taxFor(account: Pick<CommercialAccount, "country" | "region" | "taxId">, finance: FinanceData): TaxDecision {
  const entity = finance.entity.legalName;
  const rule = findTaxRule(account, finance.tax);
  if (!rule) {
    return { ok: false, ruleId: null, rateBps: 0, label: "No tax rule", note: `Finance needs to add a tax rule for ${account.country || "the customer's country"} before it can be quoted.`, servicesTaxable: true };
  }
  if (same(account.country, "United States") && !account.region.trim()) {
    return { ok: false, ruleId: rule.id, rateBps: 0, label: "State needed", note: "Record the customer's state. US sales tax depends on it.", servicesTaxable: rule.servicesTaxable };
  }
  const where = rule.region ? `${rule.region}, ${rule.country}` : rule.country;
  const base = { ruleId: rule.id, servicesTaxable: rule.servicesTaxable };

  if (rule.treatment === "none") {
    return { ...base, ok: true, rateBps: 0, label: `${rule.name} not charged`, note: rule.note || `${entity} isn't registered for ${rule.name} in ${where}.` };
  }
  if (rule.treatment === "reverse") {
    if (taxIdValid(account.country, account.taxId)) {
      return { ...base, ok: true, rateBps: 0, label: `${rule.name} reverse charge`, note: `The customer accounts for ${rule.name} in ${where} under tax ID ${normaliseTaxId(account.taxId)}.` };
    }
    const hint = TAX_ID_HINT[account.country];
    return {
      ...base,
      ok: false,
      rateBps: 0,
      label: `${rule.name} ID needed`,
      note: `${entity} isn't registered for ${rule.name} in ${where}, so the customer must account for it under the reverse charge. Record a valid ${rule.name} number${hint ? ` (${hint})` : ""}${account.taxId ? `; ${normaliseTaxId(account.taxId)} isn't one` : ""}.`,
    };
  }
  if (!rule.registrationNumber?.trim()) {
    return { ...base, ok: false, rateBps: 0, label: `${rule.name} registration missing`, note: `The ${where} rule charges ${rule.name}, but there is no ${entity} registration number on it. Finance must add one before tax can be charged.` };
  }
  return { ...base, ok: true, rateBps: rule.rateBps, label: `${rule.name} at ${formatPct(rule.rateBps)}`, note: `Charged under ${entity} registration ${rule.registrationNumber} in ${where}.` };
}

/** Problems that stop a set of tax rules being published. */
export function taxRuleErrors(rules: TaxRule[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const r of rules) {
    const key = `${r.country.trim().toLowerCase()}|${(r.region ?? "").trim().toLowerCase()}`;
    if (seen.has(key)) errors.push(`${r.region ? `${r.region}, ` : ""}${r.country} has more than one rule.`);
    seen.add(key);
    if (!r.country.trim()) errors.push("Every tax rule needs a country.");
    if (!r.name.trim()) errors.push(`${r.country}: name the tax.`);
    if (!Number.isInteger(r.rateBps) || r.rateBps < 0 || r.rateBps > 5000) errors.push(`${r.country}: the rate must be between 0% and 50%.`);
    if (r.treatment === "charge" && !r.registrationNumber?.trim()) errors.push(`${r.country}: a rule that charges ${r.name} needs Scrubbe's registration number.`);
  }
  return errors;
}
