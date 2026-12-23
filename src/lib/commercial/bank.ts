import type { BankDetails, Currency } from "./types";

/**
 * Format and checksum validation for the details Scrubbe gives customers to
 * pay into. It catches typing errors; it doesn't prove the account is
 * Scrubbe's. That is what the second person's confirmation is for.
 */

const digits = (v: string) => v.replace(/[\s-]/g, "");

/** ABA routing number: 9 digits with a weighted checksum. */
export function abaValid(value: string): boolean {
  const d = digits(value);
  if (!/^\d{9}$/.test(d)) return false;
  const n = d.split("").map(Number);
  const sum = 3 * ((n[0] ?? 0) + (n[3] ?? 0) + (n[6] ?? 0)) + 7 * ((n[1] ?? 0) + (n[4] ?? 0) + (n[7] ?? 0)) + ((n[2] ?? 0) + (n[5] ?? 0) + (n[8] ?? 0));
  return sum % 10 === 0;
}

export const sortCodeValid = (value: string) => /^\d{6}$/.test(digits(value));

const IBAN_LENGTH: Record<string, number> = { GB: 22, IE: 22, DE: 22, FR: 27, NL: 18, BE: 16, ES: 24, IT: 27, LU: 20, NO: 15, CH: 21, PT: 25, AT: 20 };

/** ISO 13616: country, check digits, BBAN; mod 97 of the rearranged number is 1. */
export function ibanValid(value: string): boolean {
  const iban = value.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const expected = IBAN_LENGTH[iban.slice(0, 2)];
  if (expected && iban.length !== expected) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const code = ch >= "A" && ch <= "Z" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const digit of code) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

export const swiftValid = (value: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(value.replace(/\s/g, "").toUpperCase());

export const BANK_FIELD_LABEL: Record<Exclude<keyof BankDetails, "currency">, string> = {
  holder: "Account name",
  bankName: "Bank name",
  bankAddress: "Bank address",
  accountType: "Account type",
  routingNumber: "ACH routing number",
  wireRoutingNumber: "Wire routing number",
  sortCode: "Sort code",
  accountNumber: "Account number",
  iban: "IBAN",
  swift: "Swift/BIC",
};

/** The fields each currency's account uses, in the order customers read them. */
export const BANK_FIELDS: Record<Currency, Array<Exclude<keyof BankDetails, "currency">>> = {
  USD: ["holder", "bankName", "bankAddress", "accountType", "routingNumber", "wireRoutingNumber", "accountNumber", "swift"],
  GBP: ["holder", "bankName", "bankAddress", "sortCode", "accountNumber", "iban", "swift"],
  EUR: ["holder", "bankName", "bankAddress", "iban", "swift"],
};

const REQUIRED: Record<Currency, Array<Exclude<keyof BankDetails, "currency">>> = {
  USD: ["holder", "bankName", "routingNumber", "accountNumber"],
  GBP: ["holder", "bankName", "sortCode", "accountNumber"],
  EUR: ["holder", "bankName", "iban", "swift"],
};

export const RAILS: Record<Currency, string> = {
  USD: "ACH credit or wire transfer",
  GBP: "Bacs or Faster Payments",
  EUR: "SEPA credit transfer",
};

export function blankBankDetails(currency: Currency): BankDetails {
  return { currency, holder: "", bankName: "", bankAddress: "", accountType: "", routingNumber: "", wireRoutingNumber: "", sortCode: "", accountNumber: "", iban: "", swift: "" };
}

export function bankErrors(b: BankDetails): string[] {
  const errors: string[] = [];
  for (const f of REQUIRED[b.currency]) if (!b[f].trim()) errors.push(`${BANK_FIELD_LABEL[f]} is missing`);
  if (b.routingNumber && !abaValid(b.routingNumber)) errors.push("The ACH routing number fails its checksum");
  if (b.wireRoutingNumber && !abaValid(b.wireRoutingNumber)) errors.push("The wire routing number fails its checksum");
  if (b.sortCode && !sortCodeValid(b.sortCode)) errors.push("A sort code is 6 digits");
  if (b.accountNumber) {
    const n = digits(b.accountNumber);
    if (b.currency === "GBP" && !/^\d{8}$/.test(n)) errors.push("A UK account number is 8 digits");
    if (b.currency === "USD" && !/^\d{4,17}$/.test(n)) errors.push("A US account number is 4 to 17 digits");
  }
  if (b.iban && !ibanValid(b.iban)) errors.push("The IBAN fails its check digits");
  if (b.iban && b.currency === "GBP" && b.sortCode && b.accountNumber && ibanValid(b.iban)) {
    const iban = b.iban.replace(/\s/g, "").toUpperCase();
    if (iban.slice(8, 14) !== digits(b.sortCode) || iban.slice(14) !== digits(b.accountNumber)) errors.push("The IBAN doesn't match the sort code and account number");
  }
  if (b.swift && !swiftValid(b.swift)) errors.push("A Swift/BIC is 8 or 11 characters");
  return errors;
}

export function mask(value: string): string {
  const v = value.replace(/\s/g, "");
  if (v.length <= 4) return v;
  return `•••• ${v.slice(-4)}`;
}

/** Bacs and Faster Payments carry 18 characters; SCR-TN0007-INV000123 becomes SCRTN0007INV000123. */
export const shortReference = (reference: string) => reference.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 18);
