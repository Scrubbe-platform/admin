"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { useCurrentUser } from "@/hooks/useAuth";
import * as api from "@/lib/api/commercial";
import { COMMERCIAL_CAPABILITIES, commercialCapabilities, type CommercialCapability } from "@/lib/commercial/access";
import type { Actor } from "@/lib/commercial/types";
import { toastError, toastSuccess } from "@/lib/toast";
import type { Capability } from "@/types/user";

export const commercialKeys = {
  all: ["commercial"] as const,
  accounts: (search: string) => ["commercial", "accounts", search] as const,
  account: (id: string) => ["commercial", "account", id] as const,
  quotations: (status: string) => ["commercial", "quotations", status] as const,
  quotation: (id: string) => ["commercial", "quotation", id] as const,
  contracts: (status: string) => ["commercial", "contracts", status] as const,
  contract: (id: string) => ["commercial", "contract", id] as const,
  approvals: ["commercial", "approvals"] as const,
  catalogue: ["commercial", "catalogue"] as const,
  finance: ["commercial", "finance"] as const,
  banks: ["commercial", "banks"] as const,
};

const isCommercial = (c: Capability): c is CommercialCapability => (COMMERCIAL_CAPABILITIES as Capability[]).includes(c);

/** The signed-in person and what they may do in the commercial console. */
export function useCommercialAccess(): { actor: Actor | null; can: (capability: Capability) => boolean } {
  const { user, can } = useCurrentUser();

  return useMemo(() => {
    const caps = commercialCapabilities(user);
    return {
      actor: user ? { id: user.id, name: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email } : null,
      can: (c: Capability) => (isCommercial(c) ? caps.has(c) : can(c)),
    };
    // `can` is recreated each render but only depends on `user`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
}

export const useAccounts = (search = "") => useQuery({ queryKey: commercialKeys.accounts(search), queryFn: () => api.fetchAccounts(search) });
export const useAccount = (id: string) => useQuery({ queryKey: commercialKeys.account(id), queryFn: () => api.fetchAccount(id) });
export const useQuotations = (status = "") => useQuery({ queryKey: commercialKeys.quotations(status), queryFn: () => api.fetchQuotations(status) });
export const useQuotation = (id: string) => useQuery({ queryKey: commercialKeys.quotation(id), queryFn: () => api.fetchQuotation(id) });
export const useContracts = (status = "") => useQuery({ queryKey: commercialKeys.contracts(status), queryFn: () => api.fetchContracts(status) });
export const useContract = (id: string) => useQuery({ queryKey: commercialKeys.contract(id), queryFn: () => api.fetchContract(id) });
export const useApprovals = () => useQuery({ queryKey: commercialKeys.approvals, queryFn: api.fetchApprovals, refetchInterval: 60_000 });
export const useCatalogue = () => useQuery({ queryKey: commercialKeys.catalogue, queryFn: api.fetchCatalogue });
export const useFinance = () => useQuery({ queryKey: commercialKeys.finance, queryFn: api.fetchFinance });
export const useBankRegister = () => useQuery({ queryKey: commercialKeys.banks, queryFn: api.fetchBankRegister });

/**
 * A commercial write. Every one can change more than its own record (an
 * acceptance creates a contract, a payment lifts a suspension), so success
 * refreshes everything commercial rather than guessing which keys moved.
 */
export function useCommercialMutation<V, R>(fn: (vars: V) => Promise<R>, opts: { success?: string | ((r: R) => string); fallback?: string; onSuccess?: (r: R) => void } = {}) {
  const qc = useQueryClient();
  return useMutation<R, unknown, V>({
    mutationFn: fn,
    onSuccess: (result) => {
      const message = typeof opts.success === "function" ? opts.success(result) : opts.success;
      if (message) toastSuccess(message);
      opts.onSuccess?.(result);
      void qc.invalidateQueries({ queryKey: commercialKeys.all });
    },
    onError: (error) => toastError(error, opts.fallback ?? "That didn't go through."),
  });
}
