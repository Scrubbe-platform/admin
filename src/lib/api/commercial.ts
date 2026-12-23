import { request } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import type {
  AcceptanceInput,
  AccountDetail,
  AccountInput,
  ApprovalItem,
  Assessment,
  BankDetails,
  BankRegister,
  CatalogueData,
  CommercialAccount,
  ContractDetail,
  ContractSummary,
  EntitlementKind,
  FinanceData,
  PaymentInstructions,
  QuotationDetail,
  QuotationSummary,
  QuoteConfig,
  VersionedSettings,
} from "@/lib/commercial/types";
import { ApiError } from "@/types/api";

/**
 * The commercial console's API: /api/v1/admin/commercial on the Scrubbe API.
 * The contract is written up in docs/commercial-api.md.
 */

type Method = "GET" | "POST" | "PUT" | "DELETE";
type Query = Record<string, string | undefined>;

/**
 * The server has no such route, as opposed to no such record: the commercial
 * API isn't deployed yet. Pages show an empty state for it, not an error.
 */
export class CommercialApiMissing extends ApiError {
  constructor(message: string) {
    super(message, 404, false);
    this.name = "CommercialApiMissing";
  }
}

/** A 404 with no message, or the server's own "Route GET /api/v1/... not found". */
function routeMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404 && (!error.fromServer || /^Route [A-Z]+ \S+ not found/i.test(error.message));
}

/** Lists read as empty until the API exists, so their pages show their usual empty state. */
const LIST_PATHS = new Set(["/accounts", "/quotations", "/contracts", "/approvals"]);

async function call<T>(method: Method, path: string, body?: unknown, query: Query = {}): Promise<T> {
  const params = Object.fromEntries(Object.entries(query).filter((e): e is [string, string] => !!e[1]));
  try {
    return await request<T>({ method, url: `${ENDPOINTS.commercial}${path}`, data: body, params });
  } catch (error) {
    if (!routeMissing(error)) throw error;
    if (method === "GET" && LIST_PATHS.has(path)) return [] as unknown as T;
    throw new CommercialApiMissing(
      method === "GET" ? "There's nothing here yet." : "This can't be saved yet. The Scrubbe API doesn't have the commercial console's endpoints.",
    );
  }
}

const enc = encodeURIComponent;

// Accounts
export const fetchAccounts = (search?: string) => call<CommercialAccount[]>("GET", "/accounts", undefined, { search });
export const fetchAccount = (id: string) => call<AccountDetail>("GET", `/accounts/${enc(id)}`);
export const createAccount = (input: AccountInput) => call<CommercialAccount>("POST", "/accounts", input);
export const updateAccount = (id: string, input: AccountInput) => call<CommercialAccount>("PUT", `/accounts/${enc(id)}`, input);
export const saveAssessment = (id: string, assessment: Assessment) => call<CommercialAccount>("PUT", `/accounts/${enc(id)}/assessment`, assessment);
export const linkWorkspace = (id: string, workspace: { id: string; name: string } | null) => call<CommercialAccount>("PUT", `/accounts/${enc(id)}/workspace`, { workspace });

// Quotations
export const fetchQuotations = (status?: string) => call<QuotationSummary[]>("GET", "/quotations", undefined, { status });
export const fetchQuotation = (id: string) => call<QuotationDetail>("GET", `/quotations/${enc(id)}`);
export const createQuotation = (accountId: string) => call<QuotationDetail>("POST", "/quotations", { accountId });
export const saveQuoteConfig = (id: string, config: QuoteConfig, stage?: number) => call<QuotationDetail>("PUT", `/quotations/${enc(id)}/config`, { config, stage });
export const repriceQuotation = (id: string) => call<QuotationDetail>("POST", `/quotations/${enc(id)}/reprice`);
export const submitQuotation = (id: string, comment: string) => call<QuotationDetail>("POST", `/quotations/${enc(id)}/submit`, { comment });
export const decideQuotation = (id: string, decision: "approved" | "returned" | "rejected", note: string) =>
  call<QuotationDetail>("POST", `/quotations/${enc(id)}/decision`, { decision, note });
export const withdrawQuotation = (id: string) => call<QuotationDetail>("POST", `/quotations/${enc(id)}/withdraw`);
export const issueQuotation = (id: string) => call<QuotationDetail>("POST", `/quotations/${enc(id)}/issue`);
export const recordAcceptance = (id: string, input: AcceptanceInput) => call<QuotationDetail & { contractId: string }>("POST", `/quotations/${enc(id)}/acceptance`, input);
export const recordDecline = (id: string, reason: string) => call<QuotationDetail>("POST", `/quotations/${enc(id)}/decline`, { reason });
export const reviseQuotation = (id: string, reason: string) => call<QuotationDetail>("POST", `/quotations/${enc(id)}/revise`, { reason });

// Contracts
export const fetchContracts = (status?: string) => call<ContractSummary[]>("GET", "/contracts", undefined, { status });
export const fetchContract = (id: string) => call<ContractDetail>("GET", `/contracts/${enc(id)}`);
export const countersignContract = (id: string) => call<ContractDetail>("POST", `/contracts/${enc(id)}/countersign`);
export const completeMilestone = (id: string, index: number) => call<ContractDetail>("POST", `/contracts/${enc(id)}/milestones/${index}/complete`);
export const suspendContract = (id: string, reason: string) => call<ContractDetail>("POST", `/contracts/${enc(id)}/suspend`, { reason });
export const reinstateContract = (id: string, reason: string) => call<ContractDetail>("POST", `/contracts/${enc(id)}/reinstate`, { reason });
export const recordNonRenewal = (id: string, reason: string) => call<ContractDetail>("POST", `/contracts/${enc(id)}/non-renewal`, { reason });
export const prepareRenewal = (id: string) => call<QuotationDetail>("POST", `/contracts/${enc(id)}/renewal`);
export const fetchInstructions = (id: string, invoiceId: string) => call<PaymentInstructions>("GET", `/contracts/${enc(id)}/invoices/${enc(invoiceId)}/instructions`);

// Entitlement overrides
export interface OverrideRequest {
  kind: EntitlementKind;
  item: string;
  quantity: number;
  days: number;
  reason: string;
}
export const requestOverride = (contractId: string, body: OverrideRequest) => call<ContractDetail>("POST", `/contracts/${enc(contractId)}/overrides`, body);
export const decideOverride = (id: string, approve: boolean, note: string) => call<ContractDetail>("POST", `/overrides/${enc(id)}/decision`, { approve, note });
export const revokeOverride = (id: string, reason: string) => call<ContractDetail>("POST", `/overrides/${enc(id)}/revoke`, { reason });

// Approvals inbox
export const fetchApprovals = () => call<ApprovalItem[]>("GET", "/approvals");

// Catalogue, pricing rules and approval policy
export const fetchCatalogue = () => call<VersionedSettings<CatalogueData>>("GET", "/catalogue");
export const saveCatalogueDraft = (data: CatalogueData) => call<VersionedSettings<CatalogueData>>("PUT", "/catalogue/draft", data);
export const requestCataloguePublish = (effectiveFrom: string, note: string) => call<VersionedSettings<CatalogueData>>("POST", "/catalogue/draft/request", { effectiveFrom, note });
export const withdrawCatalogueRequest = () => call<VersionedSettings<CatalogueData>>("POST", "/catalogue/draft/withdraw");
export const publishCatalogue = () => call<VersionedSettings<CatalogueData>>("POST", "/catalogue/draft/publish");
export const discardCatalogueDraft = () => call<VersionedSettings<CatalogueData>>("DELETE", "/catalogue/draft");

// Finance settings
export const fetchFinance = () => call<VersionedSettings<FinanceData>>("GET", "/finance");
export const saveFinanceDraft = (data: FinanceData) => call<VersionedSettings<FinanceData>>("PUT", "/finance/draft", data);
export const requestFinancePublish = (note: string) => call<VersionedSettings<FinanceData>>("POST", "/finance/draft/request", { note });
export const withdrawFinanceRequest = () => call<VersionedSettings<FinanceData>>("POST", "/finance/draft/withdraw");
export const publishFinance = () => call<VersionedSettings<FinanceData>>("POST", "/finance/draft/publish");
export const discardFinanceDraft = () => call<VersionedSettings<FinanceData>>("DELETE", "/finance/draft");

// Bank details
export const fetchBankRegister = () => call<BankRegister>("GET", "/bank-accounts");
export const proposeBankChange = (details: BankDetails, how: string) => call<BankRegister>("POST", "/bank-accounts/changes", { details, how });
export const decideBankChange = (id: string, approve: boolean, note: string) => call<BankRegister>("POST", `/bank-changes/${enc(id)}/decision`, { approve, note });
export const withdrawBankChange = (id: string) => call<BankRegister>("POST", `/bank-changes/${enc(id)}/withdraw`);
