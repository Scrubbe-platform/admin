import type { ApprovalLevel } from "./types";
import type { Capability, CurrentUser, StaffRole } from "@/types/user";

/**
 * Who may do what in the commercial console. The server is the authority and
 * sends each person's capabilities; the console only hides what they can't use.
 *
 * Two-person rules sit on top of capabilities and are checked by user ID on
 * the server: nobody approves, countersigns, publishes or confirms something
 * they created, requested or submitted, and one person approves at most one
 * level of a quotation version.
 */

export type CommercialCapability = Extract<
  Capability,
  "commercial.quote" | "commercial.approve" | "finance.approve" | "executive.approve" | "pricing.manage" | "finance.manage"
>;

export const COMMERCIAL_CAPABILITIES: CommercialCapability[] = [
  "commercial.quote",
  "commercial.approve",
  "finance.approve",
  "executive.approve",
  "pricing.manage",
  "finance.manage",
];

export const COMMERCIAL_CAPABILITY_LABEL: Record<CommercialCapability, string> = {
  "commercial.quote": "Prepare quotations, accounts and renewals; record customer acceptance; request entitlement overrides",
  "commercial.approve": "Commercial approval; countersign contracts; decide entitlement overrides",
  "finance.approve": "Financial approval of quotations",
  "executive.approve": "Executive approval of quotations",
  "pricing.manage": "Draft and publish the catalogue, pricing rules and approval policy",
  "finance.manage": "Tax, currency, bank details and collections; suspend for non-payment; close usage months",
};

/**
 * The grants the server is expected to make (server/src/modules/platform-admin/guard.ts).
 * Executive approval is the owner's alone; finance publishes tax and bank
 * changes; administrators run sales and pricing.
 */
export const COMMERCIAL_ROLE_GRANTS: Record<StaffRole, CommercialCapability[]> = {
  OWNER: [...COMMERCIAL_CAPABILITIES],
  ADMIN: ["commercial.quote", "commercial.approve", "pricing.manage"],
  FINANCE: ["finance.approve", "finance.manage"],
  SUPPORT: [],
  EDITOR: [],
};

export const LEVEL_CAPABILITY: Record<ApprovalLevel, CommercialCapability> = {
  commercial: "commercial.approve",
  financial: "finance.approve",
  executive: "executive.approve",
};

export const LEVEL_LABEL: Record<ApprovalLevel, string> = {
  commercial: "Commercial",
  financial: "Financial",
  executive: "Executive",
};

/**
 * The commercial capabilities a person holds. Until the server's guard sends
 * any commercial capability, the console falls back to the role grants above
 * for people who can read billing, so the screens are usable while the
 * server catches up. The server still enforces its own answer.
 */
export function commercialCapabilities(user: Pick<CurrentUser, "role" | "capabilities"> | null | undefined): Set<Capability> {
  if (!user) return new Set();
  const sent = user.capabilities.filter((c): c is CommercialCapability => (COMMERCIAL_CAPABILITIES as Capability[]).includes(c));
  if (sent.length) return new Set(sent);
  if (!user.capabilities.includes("billing.read")) return new Set();
  return new Set(COMMERCIAL_ROLE_GRANTS[user.role] ?? []);
}
