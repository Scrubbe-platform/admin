/**
 * Dates and money for the commercial engine.
 *
 * Dates are ISO calendar days (YYYY-MM-DD) and are computed in UTC, so a
 * schedule never shifts by a day because of the viewer's time zone.
 * Money is an integer count of minor units (cents, pence). Percentages are
 * basis points: 1250 is 12.5%. Nothing here uses floating-point money.
 */

export type ISODate = string;

export function todayISO(): ISODate {
  return new Date().toISOString().slice(0, 10);
}

function parts(date: ISODate): [number, number, number] {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return [y ?? 1970, m ?? 1, d ?? 1];
}

const utc = (date: ISODate) => {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d);
};

const fromUtc = (ms: number): ISODate => new Date(ms).toISOString().slice(0, 10);

export function addDays(date: ISODate, days: number): ISODate {
  return fromUtc(utc(date) + days * 86_400_000);
}

/** Calendar months; the 31st becomes the last day of a shorter month. */
export function addMonths(date: ISODate, months: number): ISODate {
  const [y, m, d] = parts(date);
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** YYYY-MM */
export const monthOf = (date: ISODate) => date.slice(0, 7);
export const monthStart = (month: string): ISODate => `${month}-01`;
export const monthEnd = (month: string): ISODate => addDays(addMonths(monthStart(month), 1), -1);

export function formatDay(date: ISODate | null | undefined): string {
  if (!date) return "—";
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatMonth(month: string): string {
  const [y, m] = parts(`${month}-01`);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

// ── Money ────────────────────────────────────────────────────────────────────

/** Half away from zero, which is what invoices and tax authorities expect. */
export function round(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value));
}

/** `amount` × `basisPoints` / 10,000, rounded to a whole minor unit. */
export function bps(amount: number, basisPoints: number): number {
  return round((amount * basisPoints) / 10_000);
}

/** `part` as basis points of `whole`; 0 when `whole` is 0. */
export function ratioBps(part: number, whole: number): number {
  return whole === 0 ? 0 : round((part * 10_000) / whole);
}

export function formatMoney(minor: number | null | undefined, currency: string, wholeUnits = false): string {
  if (minor == null) return "—";
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      minimumFractionDigits: wholeUnits ? 0 : 2,
      maximumFractionDigits: wholeUnits ? 0 : 2,
    }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

export function formatPct(basisPoints: number): string {
  return `${(basisPoints / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}%`;
}

export const formatCount = (n: number) => n.toLocaleString("en-GB");

export const pad = (n: number, width: number) => String(n).padStart(width, "0");

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
