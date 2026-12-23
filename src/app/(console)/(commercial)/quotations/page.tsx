"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CommercialStatus } from "@/components/commercial/parts";
import { DataTable, FilterTabs, PageBody, relative, Section, type Column } from "@/components/console/kit";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, Field, Select } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/states";
import { useAccounts, useCommercialAccess, useCommercialMutation, useQuotations } from "@/hooks/useCommercial";
import { createQuotation } from "@/lib/api/commercial";
import { LEVEL_LABEL } from "@/lib/commercial/access";
import type { QuotationSummary } from "@/lib/commercial/types";
import { formatMoney } from "@/lib/commercial/util";

type Filter = "" | "draft" | "in_approval" | "approved" | "issued" | "accepted" | "closed";
const CLOSED = ["declined", "expired", "rejected", "superseded"];

const COLUMNS: Column<QuotationSummary>[] = [
  { key: "ref", header: "Quotation", render: (q) => <span className="font-mono text-xs">{q.reference}</span> },
  {
    key: "account",
    header: "Account",
    render: (q) => (
      <div>
        <p className="text-ink">{q.accountName}</p>
        <p className="text-xs text-ink-faint">
          {q.kind === "renewal" ? "Renewal" : "New business"} · version {q.version}
        </p>
      </div>
    ),
  },
  { key: "mrr", header: "Monthly", className: "text-right", render: (q) => <span className="tabular-nums">{formatMoney(q.mrr, q.currency)}</span> },
  { key: "tcv", header: "Contract value", className: "text-right", render: (q) => <span className="tabular-nums">{formatMoney(q.tcv, q.currency)}</span> },
  {
    key: "status",
    header: "Status",
    render: (q) => (
      <div className="space-y-1">
        <CommercialStatus status={q.status} />
        {q.pendingLevel ? <p className="text-2xs text-ink-faint">Waiting for {LEVEL_LABEL[q.pendingLevel].toLowerCase()}</p> : null}
      </div>
    ),
  },
  { key: "owner", header: "Owner", render: (q) => <span className="text-ink-muted">{q.owner.name}</span> },
  { key: "updated", header: "Updated", render: (q) => <span className="text-ink-muted">{relative(q.updatedAt)}</span> },
];

export default function QuotationsPage() {
  const { can } = useCommercialAccess();
  const [filter, setFilter] = useState<Filter>("");
  const [creating, setCreating] = useState(false);
  const list = useQuotations();
  const all = list.data ?? [];
  const rows = all.filter((q) => (filter === "" ? true : filter === "closed" ? CLOSED.includes(q.status) : q.status === filter || (filter === "draft" && q.status === "returned")));
  const count = (f: Filter) => all.filter((q) => (f === "closed" ? CLOSED.includes(q.status) : q.status === f || (f === "draft" && q.status === "returned"))).length;

  return (
    <>
      <PageHeader
        title="Quotations"
        description="Assess the customer, configure from the catalogue, adjust, get approval, issue, then record the customer's signature."
        actions={
          can("commercial.quote") ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New quotation
            </Button>
          ) : null
        }
      />
      <PageBody>
        <Section title="All quotations">
          <div className="border-b border-line px-4 py-3">
            <FilterTabs
              value={filter}
              onChange={setFilter}
              options={[
                { value: "", label: "All", count: all.length },
                { value: "draft", label: "Draft", count: count("draft") },
                { value: "in_approval", label: "In approval", count: count("in_approval") },
                { value: "approved", label: "Approved", count: count("approved") },
                { value: "issued", label: "Issued", count: count("issued") },
                { value: "accepted", label: "Accepted", count: count("accepted") },
                { value: "closed", label: "Closed", count: count("closed") },
              ]}
            />
          </div>
          <DataTable
            columns={COLUMNS}
            rows={rows}
            isLoading={list.isLoading}
            error={list.error}
            onRetry={() => list.refetch()}
            rowHref={(q) => `/quotations/${q.id}`}
            empty={{ title: "No quotations", body: filter ? "None in this state." : "Start one from an account." }}
          />
        </Section>
      </PageBody>
      <NewQuotation open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function NewQuotation({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const accounts = useAccounts();
  const [accountId, setAccountId] = useState("");
  const create = useCommercialMutation((id: string) => createQuotation(id), {
    success: "Quotation created from the account's assessment.",
    onSuccess: (d) => router.push(`/quotations/${d.quotation.id}`),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New quotation"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!accountId} loading={create.isPending} onClick={() => create.mutate(accountId)}>
            Create
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Account" htmlFor="new-quote-account" required hint={<Link href="/accounts?new=1" className="text-signal-strong hover:underline">New account</Link>}>
          <Select id="new-quote-account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Choose an account…</option>
            {(accounts.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.country}
                {a.workspace ? "" : " · prospect"}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-xs leading-5 text-ink-muted">
          The configuration starts from the account&apos;s assessment and the live catalogue. Prospects without a workspace can be quoted; the account must be linked to a workspace before the contract is countersigned.
        </p>
      </div>
    </Modal>
  );
}
