"use client";

import { useState } from "react";

import { CommercialStatus } from "@/components/commercial/parts";
import { DataTable, FilterTabs, PageBody, Section, type Column } from "@/components/console/kit";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/primitives";
import { useContracts } from "@/hooks/useCommercial";
import { PACKAGE_LABEL } from "@/lib/commercial/catalogue";
import type { ContractSummary } from "@/lib/commercial/types";
import { formatDay, formatMoney } from "@/lib/commercial/util";

type Filter = "" | "awaiting_countersignature" | "scheduled" | "active" | "suspended" | "renewal" | "overdue" | "ended";

const COLUMNS: Column<ContractSummary>[] = [
  { key: "ref", header: "Contract", render: (c) => <span className="font-mono text-xs">{c.reference}</span> },
  { key: "account", header: "Account", render: (c) => <span className="text-ink">{c.accountName}</span> },
  { key: "pkg", header: "Package", render: (c) => <span className="text-ink-muted">{PACKAGE_LABEL[c.package]}</span> },
  { key: "mrr", header: "Monthly", className: "text-right", render: (c) => <span className="tabular-nums">{formatMoney(c.mrr, c.currency)}</span> },
  { key: "term", header: "Term", render: (c) => <span className="text-ink-muted">{formatDay(c.startDate)} – {formatDay(c.endDate)}</span> },
  {
    key: "status",
    header: "Status",
    render: (c) => (
      <div className="flex flex-wrap gap-1">
        <CommercialStatus status={c.status} />
        {c.renewalDue ? <Badge tone="info">Renewal due</Badge> : null}
        {c.renewedByContractId ? <Badge>Renewed</Badge> : null}
      </div>
    ),
  },
  { key: "overdue", header: "Overdue", className: "text-right", render: (c) => (c.overdue ? <span className="tabular-nums text-danger">{formatMoney(c.overdue, c.currency)}</span> : <span className="text-ink-faint">—</span>) },
];

export default function ContractsPage() {
  const [filter, setFilter] = useState<Filter>("");
  const list = useContracts();
  const all = list.data ?? [];
  const match = (c: ContractSummary, f: Filter) => (f === "" ? true : f === "renewal" ? c.renewalDue : f === "overdue" ? c.overdue > 0 : c.status === f);
  const opt = (value: Filter, label: string) => ({ value, label, count: all.filter((c) => match(c, value)).length });

  return (
    <>
      <PageHeader
        title="Contracts"
        description="Signed agreements. Service starts on the start date once both sides have signed; invoices follow the schedule, and payment never holds up the start."
      />
      <PageBody>
        <Section title="All contracts">
          <div className="border-b border-line px-4 py-3">
            <FilterTabs
              value={filter}
              onChange={setFilter}
              options={[
                opt("", "All"),
                opt("awaiting_countersignature", "To countersign"),
                opt("scheduled", "Scheduled"),
                opt("active", "Active"),
                opt("suspended", "Suspended"),
                opt("overdue", "Overdue"),
                opt("renewal", "Renewal due"),
                opt("ended", "Ended"),
              ]}
            />
          </div>
          <DataTable
            columns={COLUMNS}
            rows={all.filter((c) => match(c, filter))}
            isLoading={list.isLoading}
            error={list.error}
            onRetry={() => list.refetch()}
            rowHref={(c) => `/contracts/${c.id}`}
            empty={{ title: "No contracts", body: filter ? "None in this state." : "A contract is created when a customer's acceptance of a quotation is recorded." }}
          />
        </Section>
      </PageBody>
    </>
  );
}
