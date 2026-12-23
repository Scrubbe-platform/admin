"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Link2, Plus, Unlink } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AccountForm, accountInputValid, toInput } from "@/components/commercial/AccountForm";
import { AssessmentForm } from "@/components/commercial/AssessmentForm";
import { CommercialStatus, LoadFailed } from "@/components/commercial/parts";
import { DataTable, PageBody, SearchInput, Section, useDebounced, type Column } from "@/components/console/kit";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorState, Modal, TableSkeleton } from "@/components/ui/states";
import { useAccount, useCommercialAccess, useCommercialMutation, useFinance } from "@/hooks/useCommercial";
import * as api from "@/lib/api/commercial";
import { fetchWorkspaces } from "@/lib/api/staff";
import { PACKAGE_LABEL } from "@/lib/commercial/catalogue";
import { liveVersion } from "@/lib/commercial/engine";
import { taxFor } from "@/lib/commercial/tax";
import type { AccountDetail, AccountInput, ContractSummary, QuotationSummary } from "@/lib/commercial/types";
import { formatDay, formatMoney, todayISO } from "@/lib/commercial/util";

const QUOTE_COLUMNS: Column<QuotationSummary>[] = [
  { key: "ref", header: "Quotation", render: (q) => <span className="font-mono text-xs">{q.reference}</span> },
  { key: "kind", header: "Kind", render: (q) => <span className="text-ink-muted">{q.kind === "renewal" ? "Renewal" : "New business"} · v{q.version}</span> },
  { key: "tcv", header: "Contract value", className: "text-right", render: (q) => <span className="tabular-nums">{formatMoney(q.tcv, q.currency)}</span> },
  { key: "status", header: "Status", render: (q) => <CommercialStatus status={q.status} /> },
];

const CONTRACT_COLUMNS: Column<ContractSummary>[] = [
  { key: "ref", header: "Contract", render: (c) => <span className="font-mono text-xs">{c.reference}</span> },
  { key: "pkg", header: "Package", render: (c) => <span className="text-ink-muted">{PACKAGE_LABEL[c.package]}</span> },
  { key: "term", header: "Term", render: (c) => <span className="text-ink-muted">{formatDay(c.startDate)} – {formatDay(c.endDate)}</span> },
  { key: "status", header: "Status", render: (c) => <CommercialStatus status={c.status} /> },
];

export default function AccountPage() {
  const { id } = useParams<{ id: string }>();
  const a = useAccount(id);
  if (a.isError || !a.data)
    return (
      <>
        <PageHeader title="Account" />
        <PageBody>
          <Card>
            {a.isError ? (
              <LoadFailed error={a.error} onRetry={() => a.refetch()} title="No account to show" body="There are no accounts yet. Add the first one from Accounts." />
            ) : (
              <TableSkeleton rows={8} />
            )}
          </Card>
        </PageBody>
      </>
    );
  return <AccountView detail={a.data} />;
}

function AccountView({ detail }: { detail: AccountDetail }) {
  const router = useRouter();
  const { account } = detail;
  const { can } = useCommercialAccess();
  const write = can("commercial.quote");
  const [f, setF] = useState<AccountInput>(toInput(account));
  useEffect(() => setF(toInput(account)), [account]);
  const dirty = JSON.stringify(f) !== JSON.stringify(toInput(account));
  const [linking, setLinking] = useState(false);

  const save = useCommercialMutation((input: AccountInput) => api.updateAccount(account.id, input), { success: "Saved. Drafts for this account are re-priced." });
  const unlink = useCommercialMutation(() => api.linkWorkspace(account.id, null), { success: "Workspace unlinked." });
  const quote = useCommercialMutation(() => api.createQuotation(account.id), { success: "Quotation created.", onSuccess: (d) => router.push(`/quotations/${d.quotation.id}`) });
  // The tax treatment a quotation would get today under the live finance settings, so problems show before anyone quotes.
  const finance = useFinance();
  const decision = finance.data ? taxFor(f, liveVersion(finance.data, todayISO()).data) : null;
  const tax = decision ? `${decision.label}. ${decision.note}${decision.ok ? "" : " Quotations are blocked until this is fixed."}` : null;

  return (
    <>
      <PageHeader
        title={account.name}
        description={`${account.code} · ${account.legalName} · ${account.workspace ? `workspace ${account.workspace.name}` : "prospect, no workspace yet"}`}
        actions={
          write ? (
            <Button variant="primary" loading={quote.isPending} onClick={() => quote.mutate(undefined)}>
              <Plus className="h-4 w-4" /> New quotation
            </Button>
          ) : null
        }
      />
      <PageBody>
        <Link href="/accounts" className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> All accounts
        </Link>

        <Section
          title="Workspace"
          description="Invoices, entitlements and suspension apply to the linked workspace. A contract can't be countersigned until one is linked."
          actions={
            write ? (
              account.workspace ? (
                <Button size="sm" variant="ghost" loading={unlink.isPending} onClick={() => unlink.mutate(undefined)}>
                  <Unlink className="h-3.5 w-3.5" /> Unlink
                </Button>
              ) : (
                <Button size="sm" onClick={() => setLinking(true)}>
                  <Link2 className="h-3.5 w-3.5" /> Link a workspace
                </Button>
              )
            ) : null
          }
        >
          <p className="px-4 py-3 text-sm">
            {account.workspace ? (
              <Link href={`/workspaces/${account.workspace.id}`} className="text-signal-strong hover:underline">
                {account.workspace.name}
              </Link>
            ) : (
              <span className="text-ink-muted">Not linked.</span>
            )}
          </p>
        </Section>

        <Section
          title="Legal and tax details"
          description={tax ? `Tax on a quotation today: ${tax}` : undefined}
          actions={
            write ? (
              <>
                <Button size="sm" variant="ghost" disabled={!dirty} onClick={() => setF(toInput(account))}>
                  Undo
                </Button>
                <Button size="sm" variant="primary" disabled={!dirty || !accountInputValid(f)} loading={save.isPending} onClick={() => save.mutate(f)}>
                  Save
                </Button>
              </>
            ) : null
          }
        >
          <div className="px-4 py-4">
            <AccountForm value={f} onChange={setF} disabled={!write} />
          </div>
        </Section>

        <Section title="Assessment" description="What the customer told us about their engineering organisation. Pricing rules read it to recommend a configuration.">
          <AssessmentForm account={account} editable={write} />
        </Section>

        <div className="grid gap-3 lg:grid-cols-2">
          <Section title="Quotations">
            <DataTable columns={QUOTE_COLUMNS} rows={detail.quotations} isLoading={false} error={null} rowHref={(q) => `/quotations/${q.id}`} empty={{ title: "No quotations", body: "Start one above." }} />
          </Section>
          <Section title="Contracts">
            <DataTable columns={CONTRACT_COLUMNS} rows={detail.contracts} isLoading={false} error={null} rowHref={(c) => `/contracts/${c.id}`} empty={{ title: "No contracts", body: "One is created when a quotation is accepted." }} />
          </Section>
        </div>
      </PageBody>
      <LinkWorkspace open={linking} onClose={() => setLinking(false)} accountId={account.id} />
    </>
  );
}

function LinkWorkspace({ open, onClose, accountId }: { open: boolean; onClose: () => void; accountId: string }) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const list = useQuery({ queryKey: ["workspaces", "link", q], queryFn: () => fetchWorkspaces({ q, limit: 10 }), enabled: open && q.trim().length > 1 });
  const link = useCommercialMutation((w: { id: string; name: string }) => api.linkWorkspace(accountId, w), { success: "Workspace linked.", onSuccess: onClose });
  return (
    <Modal open={open} onClose={onClose} title="Link a workspace">
      <div className="space-y-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search workspaces by name" />
        {list.isError ? <ErrorState error={list.error} /> : null}
        <ul className="divide-y divide-line rounded-card border border-line">
          {(list.data?.items ?? []).map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span>
                <span className="text-ink">{w.name}</span>
                <span className="text-xs text-ink-faint"> · {w.subdomain ?? "no subdomain"}</span>
              </span>
              <Button size="sm" loading={link.isPending} onClick={() => link.mutate({ id: w.id, name: w.name })}>
                Link
              </Button>
            </li>
          ))}
          {q.trim().length > 1 && list.data && list.data.items.length === 0 ? <li className="px-3 py-3 text-sm text-ink-muted">No workspace matches.</li> : null}
          {q.trim().length <= 1 ? <li className="px-3 py-3 text-sm text-ink-muted">Type at least two characters.</li> : null}
        </ul>
      </div>
    </Modal>
  );
}
