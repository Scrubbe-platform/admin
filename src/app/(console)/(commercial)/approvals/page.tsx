"use client";

import Link from "next/link";
import { useState } from "react";

import { NoteDialog } from "@/components/commercial/parts";
import { PageBody, relative, Section } from "@/components/console/kit";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/states";
import { useApprovals, useCommercialAccess, useCommercialMutation } from "@/hooks/useCommercial";
import * as api from "@/lib/api/commercial";
import { LEVEL_CAPABILITY, type CommercialCapability } from "@/lib/commercial/access";
import type { ApprovalItem, ApprovalKind } from "@/lib/commercial/types";

const KIND_LABEL: Record<ApprovalKind, string> = {
  quotation: "Quotation",
  countersignature: "Countersignature",
  override: "Entitlement override",
  bank_change: "Bank details",
  finance: "Finance settings",
  catalogue: "Catalogue",
};

function capabilityFor(item: ApprovalItem): CommercialCapability {
  if (item.kind === "quotation" && item.level) return LEVEL_CAPABILITY[item.level];
  if (item.kind === "bank_change" || item.kind === "finance") return "finance.manage";
  if (item.kind === "catalogue") return "pricing.manage";
  return "commercial.approve";
}

/** Every second-person decision in one queue. Each is still made against the record it belongs to. */
export default function ApprovalsPage() {
  const list = useApprovals();
  const { can, actor } = useCommercialAccess();
  const items = list.data ?? [];
  const mine = items.filter((i) => can(capabilityFor(i)) && i.requestedBy.id !== actor?.id);
  const others = items.filter((i) => !mine.includes(i));

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Everything waiting for a second person: quotations, countersignatures, entitlement overrides, bank details and settings changes. Nobody can approve what they asked for."
      />
      <PageBody>
        {list.isError ? (
          <Card>
            <ErrorState error={list.error} onRetry={() => list.refetch()} />
          </Card>
        ) : list.isLoading ? (
          <Card>
            <TableSkeleton rows={5} />
          </Card>
        ) : (
          <>
            <Section title={`Waiting for you · ${mine.length}`}>
              {mine.length ? <Items items={mine} actionable /> : <EmptyState title="Nothing for you" body="Nothing is waiting for a decision you can make." />}
            </Section>
            <Section title={`Waiting for someone else · ${others.length}`} description="Requests you made, or that need a capability you don't have.">
              {others.length ? <Items items={others} actionable={false} /> : <p className="px-4 py-6 text-sm text-ink-muted">None.</p>}
            </Section>
          </>
        )}
      </PageBody>
    </>
  );
}

function Items({ items, actionable }: { items: ApprovalItem[]; actionable: boolean }) {
  const [open, setOpen] = useState<{ item: ApprovalItem; approve: boolean } | null>(null);
  const done = { onSuccess: () => setOpen(null) };
  const override = useCommercialMutation(({ id, approve, note }: { id: string; approve: boolean; note: string }) => api.decideOverride(id, approve, note), { success: "Decision recorded.", ...done });
  const finance = useCommercialMutation(({ approve }: { approve: boolean }) => (approve ? api.publishFinance() : api.withdrawFinanceRequest()), { success: "Done.", ...done });
  const catalogue = useCommercialMutation(({ approve }: { approve: boolean }) => (approve ? api.publishCatalogue() : api.withdrawCatalogueRequest()), { success: "Done.", ...done });
  const pending = override.isPending || finance.isPending || catalogue.isPending;

  const inline = (i: ApprovalItem) => i.kind === "override" || i.kind === "finance" || i.kind === "catalogue";

  return (
    <>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
            <div className="min-w-0 max-w-2xl">
              <div className="flex items-center gap-2">
                <Badge tone={i.kind === "bank_change" ? "danger" : "caution"}>{KIND_LABEL[i.kind]}</Badge>
                <Link href={i.href} className="text-sm text-ink hover:text-signal-strong">
                  {i.title}
                </Link>
              </div>
              <p className="mt-1 text-sm leading-6 text-ink-muted">{i.summary}</p>
              <p className="text-xs text-ink-faint">
                Asked by {i.requestedBy.name} · {relative(i.requestedAt)}
              </p>
            </div>
            <div className="flex gap-2">
              {actionable && inline(i) ? (
                <>
                  <Button size="sm" variant="primary" onClick={() => setOpen({ item: i, approve: true })}>
                    {i.kind === "override" ? "Approve" : "Publish"}
                  </Button>
                  <Button size="sm" onClick={() => setOpen({ item: i, approve: false })}>
                    {i.kind === "override" ? "Refuse" : "Send back"}
                  </Button>
                </>
              ) : (
                <Link href={i.href}>
                  <Button size="sm" variant={actionable ? "primary" : "secondary"}>
                    {actionable ? "Review" : "Open"}
                  </Button>
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
      <NoteDialog
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? `${open.approve ? (open.item.kind === "override" ? "Approve" : "Publish") : open.item.kind === "override" ? "Refuse" : "Send back"}: ${open.item.title}` : ""}
        body={open?.item.summary}
        minLength={open?.approve || open?.item.kind !== "override" ? 0 : 5}
        confirmLabel={open?.approve ? "Confirm" : "Send"}
        danger={!open?.approve}
        loading={pending}
        onConfirm={(note) => {
          if (!open) return;
          if (open.item.kind === "override") override.mutate({ id: open.item.subjectId, approve: open.approve, note });
          if (open.item.kind === "finance") finance.mutate({ approve: open.approve });
          if (open.item.kind === "catalogue") catalogue.mutate({ approve: open.approve });
        }}
      />
    </>
  );
}
