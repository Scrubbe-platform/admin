"use client";

import { ArrowLeft, Check as CheckIcon, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { AssessmentForm } from "@/components/commercial/AssessmentForm";
import { ChecksList, CommercialStatus, HistoryList, LinesTable, LoadFailed, Notice, NoteDialog, PriceSummary, ScheduleTable } from "@/components/commercial/parts";
import { ScopeForm, TermsForm } from "@/components/commercial/QuoteConfigForm";
import { KeyValues, PageBody, Section } from "@/components/console/kit";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, Card, Field, Input, Select } from "@/components/ui/primitives";
import { Modal, TableSkeleton } from "@/components/ui/states";
import { useCommercialAccess, useCommercialMutation, useQuotation } from "@/hooks/useCommercial";
import * as api from "@/lib/api/commercial";
import { LEVEL_CAPABILITY, LEVEL_LABEL } from "@/lib/commercial/access";
import { approvalsFor, blocking, checks as runChecks, isEditable, pendingLevel, price, quoteStatus, recommend, type Recommendation } from "@/lib/commercial/engine";
import { AUTHORITY_BASIS, type AcceptanceInput, type QuotationDetail, type QuoteConfig } from "@/lib/commercial/types";
import { formatDay, todayISO } from "@/lib/commercial/util";
import { cn } from "@/lib/cn";

const STAGES = ["Assessment", "Configuration", "Terms & adjustments", "Review & approval", "Issue & acceptance"] as const;

export default function QuotationPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuotation(id);
  return (
    <>
      {q.data ? null : <PageHeader title="Quotation" />}
      {q.isError ? (
        <PageBody>
          <Card>
            <LoadFailed error={q.error} onRetry={() => q.refetch()} title="No quotation to show" body="There are no quotations yet. Start one from Quotations." />
          </Card>
        </PageBody>
      ) : !q.data ? (
        <PageBody>
          <Card>
            <TableSkeleton rows={8} />
          </Card>
        </PageBody>
      ) : (
        <Workspace detail={q.data} />
      )}
    </>
  );
}

function Workspace({ detail }: { detail: QuotationDetail }) {
  const { quotation: q, account, catalogue, finance } = detail;
  const v = q.versions[q.versions.length - 1]!;
  const { can } = useCommercialAccess();
  const today = todayISO();
  const status = quoteStatus(v, today);
  const editable = isEditable(v) && can("commercial.quote");

  const [config, setConfig] = useState<QuoteConfig>(v.config);
  const [stage, setStage] = useState<number>(v.stage);
  const [reasons, setReasons] = useState<Recommendation[] | null>(null);
  useEffect(() => setConfig(v.config), [v.config]);
  useEffect(() => setStage(v.stage), [v.version, v.stage]);
  const dirty = JSON.stringify(config) !== JSON.stringify(v.config);

  // The reference engine previews unsaved edits. The server re-prices on save, and its numbers are the ones stored.
  const preview = useMemo(() => {
    if (!dirty) return { pricing: v.pricing, checks: detail.checks };
    try {
      const pricing = price(config, v.accountSnapshot ?? account, catalogue.data, finance.data);
      const checks = runChecks({
        account: v.accountSnapshot ?? account, config, pricing, catalogue: catalogue.data, finance: finance.data, verifiedCurrencies: detail.verifiedCurrencies,
        kind: q.kind, previousEndDate: detail.previousEndDate, issuedAt: v.issuedAt, today,
      });
      return { pricing, checks };
    } catch {
      return { pricing: v.pricing, checks: detail.checks };
    }
  }, [dirty, config, v, account, catalogue, finance, detail, q.kind, today]);

  const needs = editable ? approvalsFor(config, preview.pricing, catalogue.data, finance.data) : v.approvals;
  const save = useCommercialMutation(() => api.saveQuoteConfig(q.id, config, stage <= 3 ? stage : 3), { success: "Saved and re-priced." });
  const stale = editable && (catalogue.version !== detail.latest.catalogue || finance.version !== detail.latest.finance);
  const reprice = useCommercialMutation(() => api.repriceQuotation(q.id), { success: "Moved to the current catalogue and finance settings." });

  return (
    <>
      <PageHeader
        title={`${q.reference} · ${q.accountName}`}
        description={`${q.kind === "renewal" ? "Renewal" : "New business"} · version ${v.version} · prepared by ${q.owner.name} · catalogue v${catalogue.version}, finance v${finance.version}`}
        actions={<CommercialStatus status={status} />}
      />
      <PageBody>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/quotations" className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink">
            <ArrowLeft className="h-3.5 w-3.5" /> All quotations
          </Link>
          {q.contractId ? (
            <Link href={`/contracts/${q.contractId}`} className="text-xs text-signal-strong hover:underline">
              Open contract {q.contractId}
            </Link>
          ) : null}
        </div>

        {stale ? (
          <Notice tone="caution">
            A newer catalogue (v{detail.latest.catalogue}) or finance settings (v{detail.latest.finance}) are live. This draft is still priced on the versions it was created with.{" "}
            <Button size="sm" className="ml-2" loading={reprice.isPending} onClick={() => reprice.mutate(undefined)}>
              <RefreshCw className="h-3.5 w-3.5" /> Move to current prices
            </Button>
          </Notice>
        ) : null}
        {v.revisionReason ? <Notice>Revision: {v.revisionReason}</Notice> : null}
        {status === "returned" ? (
          <Notice tone="caution">
            Returned for changes: {[...v.steps].reverse().find((s) => s.decision === "returned")?.note ?? ""}
          </Notice>
        ) : null}

        <nav aria-label="Stages" className="flex flex-wrap gap-1">
          {STAGES.map((label, i) => {
            const n = i + 1;
            const done = n < v.stage || (n === 4 && ["approved", "issued", "accepted"].includes(v.status)) || (n === 5 && v.status === "accepted");
            return (
              <button
                key={label}
                type="button"
                onClick={() => setStage(n)}
                aria-current={stage === n ? "step" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
                  stage === n ? "bg-signal-soft text-signal-strong" : "text-ink-muted hover:bg-raised hover:text-ink",
                )}
              >
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border text-2xs", done ? "border-signal bg-signal text-white" : "border-line-strong")}>
                  {done ? <CheckIcon className="h-3 w-3" /> : n}
                </span>
                {label}
              </button>
            );
          })}
        </nav>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-4">
            {stage === 1 ? (
              <>
                <Section title="Account" description={account.workspace ? `Linked to workspace ${account.workspace.name}` : "A prospect. Link a workspace before the contract is countersigned."} actions={<Link href={`/accounts/${account.id}`} className="text-xs text-signal-strong hover:underline">Edit account</Link>}>
                  <KeyValues
                    rows={[
                      ["Legal name", account.legalName],
                      ["Country", account.region ? `${account.region}, ${account.country}` : account.country],
                      ["Tax ID", account.taxId || "None recorded"],
                      ["Billing address", account.address || "—"],
                      ["Invoices to", account.billingEmail || "—"],
                      ["Purchase order", account.poRequired ? account.poNumber || "Required, not yet given" : "Not required"],
                    ]}
                  />
                </Section>
                <Section
                  title="Assessment"
                  description="Saved to the account, so every quotation for it starts from the same facts."
                  actions={
                    editable ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          const r = recommend(account.assessment, catalogue.data, config);
                          setConfig(r.config);
                          setReasons(r.reasons);
                          setStage(2);
                        }}
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Apply recommendation
                      </Button>
                    ) : null
                  }
                >
                  <AssessmentForm account={account} editable={editable} />
                </Section>
              </>
            ) : null}

            {stage === 2 ? (
              <>
                {reasons ? (
                  <Section title="Why this configuration" description="From the assessment and the pricing rules. Review, then save." actions={<Button size="sm" variant="ghost" onClick={() => setReasons(null)}>Hide</Button>}>
                    <ul className="divide-y divide-line">
                      {reasons.map((r) => (
                        <li key={r.key} className="px-4 py-2.5 text-sm">
                          <p className="text-ink">{r.title}</p>
                          {r.why.map((w) => (
                            <p key={w} className="text-xs leading-5 text-ink-muted">
                              {w}
                            </p>
                          ))}
                        </li>
                      ))}
                    </ul>
                  </Section>
                ) : null}
                <Section title="Configuration">
                  <ScopeForm config={config} onChange={setConfig} catalogue={catalogue.data} finance={finance.data} disabled={!editable} />
                </Section>
              </>
            ) : null}

            {stage === 3 ? (
              <Section title="Terms and adjustments">
                <TermsForm config={config} onChange={setConfig} catalogue={catalogue.data} finance={finance.data} disabled={!editable} verifiedCurrencies={detail.verifiedCurrencies} renewal={q.kind === "renewal"} />
              </Section>
            ) : null}

            {stage === 4 ? <Review detail={detail} pricing={preview.pricing} checks={preview.checks} dirty={dirty} /> : null}
            {stage === 5 ? <Issue detail={detail} /> : null}

            <Section title="History">
              <HistoryList entries={q.history} />
            </Section>
          </div>

          <div className="space-y-3 lg:sticky lg:top-4">
            <PriceSummary
              pricing={preview.pricing}
              title={dirty ? "Price (unsaved preview)" : "Price"}
              footer={
                editable ? (
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" disabled={!dirty} onClick={() => setConfig(v.config)}>
                      Discard
                    </Button>
                    <Button variant="primary" size="sm" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(undefined)}>
                      Save
                    </Button>
                  </div>
                ) : undefined
              }
            />
            <Card>
              <div className="border-b border-line px-4 py-3">
                <h2 className="font-semibold text-sm text-ink">Approval needed</h2>
              </div>
              {needs.length === 0 ? (
                <p className="px-4 py-3 text-sm text-ink-muted">None. Within authorised sales limits.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {needs.map((n) => (
                    <li key={n.level} className="px-4 py-2.5 text-sm">
                      <p className="text-ink">{LEVEL_LABEL[n.level]}</p>
                      {n.reasons.map((r) => (
                        <p key={r} className="text-xs text-ink-muted">
                          {r}
                        </p>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            {blocking(preview.checks).length ? (
              <Card className="p-4 text-xs leading-5 text-danger">
                {blocking(preview.checks).length} check{blocking(preview.checks).length === 1 ? "" : "s"} must pass before this can be submitted. See Review &amp; approval.
              </Card>
            ) : null}
          </div>
        </div>
      </PageBody>
    </>
  );
}

function Review({ detail, pricing, checks, dirty }: { detail: QuotationDetail; pricing: QuotationDetail["quotation"]["versions"][number]["pricing"]; checks: QuotationDetail["checks"]; dirty: boolean }) {
  const q = detail.quotation;
  const v = q.versions[q.versions.length - 1]!;
  const { can, actor } = useCommercialAccess();
  const [dialog, setDialog] = useState<null | "submit" | "approved" | "returned" | "rejected">(null);
  const level = pendingLevel(v);
  const authored = !!actor && (actor.id === q.owner.id || actor.id === v.submittedBy?.id);
  const alreadyApproved = !!actor && v.steps.some((s) => s.at >= (v.submittedAt ?? "") && s.decision === "approved" && s.by.id === actor.id);
  const mayDecide = !!level && can(LEVEL_CAPABILITY[level]) && !authored && !alreadyApproved;
  const stops = blocking(checks);

  const submit = useCommercialMutation((comment: string) => api.submitQuotation(q.id, comment), {
    success: (d) => (d.quotation.versions.at(-1)?.status === "approved" ? "Within limits: approved by policy." : "Submitted for approval."),
    onSuccess: () => setDialog(null),
  });
  const decide = useCommercialMutation(({ decision, note }: { decision: "approved" | "returned" | "rejected"; note: string }) => api.decideQuotation(q.id, decision, note), {
    success: (d) => `Recorded. The quotation is now ${d.quotation.versions.at(-1)?.status.replace("_", " ")}.`,
    onSuccess: () => setDialog(null),
  });
  const withdraw = useCommercialMutation(() => api.withdrawQuotation(q.id), { success: "Withdrawn and reopened for editing." });

  return (
    <>
      <Section
        title="Approval"
        description={
          v.status === "in_approval" && level
            ? `Waiting for ${LEVEL_LABEL[level].toLowerCase()} approval. Levels go in order and each needs a different person, none of them the author.`
            : v.status === "approved"
              ? "Approved. Issue it from the next stage."
              : isEditable(v)
                ? "Submitting freezes the price and the account details. Approval follows the policy."
                : undefined
        }
        actions={
          <>
            {isEditable(v) && can("commercial.quote") ? (
              <Button variant="primary" disabled={dirty || stops.length > 0} title={dirty ? "Save first" : stops.length ? "Fix the failing checks first" : undefined} onClick={() => setDialog("submit")}>
                Submit
              </Button>
            ) : null}
            {mayDecide ? (
              <>
                <Button variant="primary" onClick={() => setDialog("approved")}>
                  Approve
                </Button>
                <Button onClick={() => setDialog("returned")}>Return</Button>
                <Button variant="danger" onClick={() => setDialog("rejected")}>
                  Reject
                </Button>
              </>
            ) : null}
            {(v.status === "in_approval" || v.status === "approved") && can("commercial.quote") ? (
              <Button variant="ghost" loading={withdraw.isPending} onClick={() => withdraw.mutate(undefined)}>
                Withdraw
              </Button>
            ) : null}
          </>
        }
      >
        {level && !mayDecide && can(LEVEL_CAPABILITY[level]) ? (
          <p className="border-b border-line px-4 py-2.5 text-xs text-ink-muted">
            {authored ? "You prepared or submitted this quotation, so someone else must decide." : "You've already approved a level of this version. A different person must decide this one."}
          </p>
        ) : null}
        {v.submitComment ? <p className="border-b border-line px-4 py-2.5 text-sm text-ink-muted">Submitted with: “{v.submitComment}”</p> : null}
        {v.steps.length ? (
          <ul className="divide-y divide-line">
            {v.steps.map((s, i) => (
              <li key={i} className="px-4 py-2.5 text-sm">
                <p className="text-ink">
                  {s.level === "policy" ? "Policy" : LEVEL_LABEL[s.level]} · {s.decision}
                </p>
                <p className="text-xs text-ink-faint">
                  {s.by.name} · {new Date(s.at).toLocaleString("en-GB")}
                  {s.note ? ` · “${s.note}”` : ""}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3 text-sm text-ink-muted">No decisions yet.</p>
        )}
      </Section>

      <Section title="Checks" description="A red check stops submission. Amber ones are shown to approvers.">
        <ChecksList checks={checks} />
      </Section>
      <Section title="Line items">
        <LinesTable pricing={pricing} />
      </Section>
      <Section title="Invoice schedule" description={`${pricing.tax.label}. ${pricing.tax.note}`}>
        <ScheduleTable rows={pricing.schedule} currency={pricing.currency} />
      </Section>

      <NoteDialog
        open={dialog === "submit"}
        onClose={() => setDialog(null)}
        title="Submit for approval"
        label="Comment for approvers"
        minLength={0}
        confirmLabel="Submit"
        loading={submit.isPending}
        onConfirm={(note) => submit.mutate(note)}
      />
      <NoteDialog
        open={dialog === "approved" || dialog === "returned" || dialog === "rejected"}
        onClose={() => setDialog(null)}
        title={dialog === "approved" ? `${level ? LEVEL_LABEL[level] : ""} approval` : dialog === "returned" ? "Return for changes" : "Reject"}
        body={dialog === "rejected" ? "Rejecting ends this version. A revision can start again from it." : dialog === "returned" ? "The author can edit and resubmit. Earlier approvals of this version no longer count." : undefined}
        label={dialog === "approved" ? "Comment" : "What needs to change"}
        minLength={dialog === "approved" ? 0 : 5}
        danger={dialog === "rejected"}
        confirmLabel={dialog === "approved" ? "Approve" : dialog === "returned" ? "Return" : "Reject"}
        loading={decide.isPending}
        onConfirm={(note) => dialog && dialog !== "submit" && decide.mutate({ decision: dialog, note })}
      />
    </>
  );
}

function Issue({ detail }: { detail: QuotationDetail }) {
  const router = useRouter();
  const q = detail.quotation;
  const v = q.versions[q.versions.length - 1]!;
  const status = quoteStatus(v, todayISO());
  const { can } = useCommercialAccess();
  const write = can("commercial.quote");
  const [dialog, setDialog] = useState<null | "accept" | "decline" | "revise">(null);

  const issue = useCommercialMutation(() => api.issueQuotation(q.id), { success: "Issued. Send it to the customer for signature." });
  const decline = useCommercialMutation((reason: string) => api.recordDecline(q.id, reason), { success: "Decline recorded.", onSuccess: () => setDialog(null) });
  const revise = useCommercialMutation((reason: string) => api.reviseQuotation(q.id, reason), { success: "New version created.", onSuccess: () => setDialog(null) });
  const accept = useCommercialMutation((input: AcceptanceInput) => api.recordAcceptance(q.id, input), {
    success: (r) => `Acceptance recorded. Contract ${r.contractId} is waiting for Scrubbe's countersignature.`,
    onSuccess: (r) => {
      setDialog(null);
      router.push(`/contracts/${r.contractId}`);
    },
  });

  return (
    <>
      <Section
        title="Issue and acceptance"
        description="The customer signs outside the console. Record who signed, when, on what authority, and where the signed copy is kept."
        actions={
          write ? (
            <>
              {status === "approved" ? (
                <Button variant="primary" loading={issue.isPending} onClick={() => issue.mutate(undefined)}>
                  Issue quotation
                </Button>
              ) : null}
              {status === "issued" ? (
                <>
                  <Button variant="primary" onClick={() => setDialog("accept")}>
                    Record acceptance
                  </Button>
                  <Button onClick={() => setDialog("decline")}>Record decline</Button>
                </>
              ) : null}
              {["issued", "expired", "declined", "rejected"].includes(status) ? (
                <Button variant="ghost" onClick={() => setDialog("revise")}>
                  Revise
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        <KeyValues
          rows={[
            ["Status", <CommercialStatus key="s" status={status} />],
            ["Issued", v.issuedAt ? `${formatDay(v.issuedAt)} by ${v.issuedBy?.name ?? ""}` : "Not yet"],
            ["Valid until", v.expiresAt ? formatDay(v.expiresAt) : `${v.config.validityDays} days from issue`],
            ["Starts", formatDay(v.config.startDate)],
            ...(v.acceptance
              ? ([
                  ["Signed by", `${v.acceptance.signerName}, ${v.acceptance.signerTitle} (${v.acceptance.signerEmail})`],
                  ["Signed on", formatDay(v.acceptance.signedOn)],
                  ["Authority", v.acceptance.authorityBasis],
                  ["Signed copy", v.acceptance.documentReference],
                  ["Recorded by", `${v.acceptance.recordedBy.name}, ${new Date(v.acceptance.recordedAt).toLocaleString("en-GB")}`],
                ] as Array<[string, string]>)
              : []),
            ...(v.declined ? ([["Declined", `${v.declined.reason} (recorded by ${v.declined.by.name})`]] as Array<[string, string]>) : []),
          ]}
        />
        {status === "draft" || status === "returned" || status === "in_approval" ? <p className="border-t border-line px-4 py-3 text-sm text-ink-muted">It can be issued once it is approved.</p> : null}
      </Section>

      <Section title="Versions">
        <ul className="divide-y divide-line">
          {[...q.versions].reverse().map((x) => (
            <li key={x.version} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="text-ink">
                Version {x.version}
                {x.revisionReason ? <span className="text-ink-muted"> · {x.revisionReason}</span> : null}
              </span>
              <CommercialStatus status={quoteStatus(x, todayISO())} />
            </li>
          ))}
        </ul>
      </Section>

      <AcceptanceDialog open={dialog === "accept"} onClose={() => setDialog(null)} loading={accept.isPending} issuedAt={v.issuedAt} onConfirm={(input) => accept.mutate(input)} />
      <NoteDialog open={dialog === "decline"} onClose={() => setDialog(null)} title="Record the customer's decline" label="Their reason" confirmLabel="Record decline" loading={decline.isPending} onConfirm={(r) => decline.mutate(r)} />
      <NoteDialog
        open={dialog === "revise"}
        onClose={() => setDialog(null)}
        title="Revise"
        body="Creates a new editable version from this one. An expired or rejected version is re-priced on the current catalogue."
        label="What the revision is for"
        confirmLabel="Create version"
        loading={revise.isPending}
        onConfirm={(r) => revise.mutate(r)}
      />
    </>
  );
}

function AcceptanceDialog({ open, onClose, onConfirm, loading, issuedAt }: { open: boolean; onClose: () => void; onConfirm: (i: AcceptanceInput) => void; loading: boolean; issuedAt: string | null }) {
  const blank: AcceptanceInput = { signerName: "", signerTitle: "", signerEmail: "", signedOn: todayISO(), authorityBasis: AUTHORITY_BASIS[0], documentReference: "" };
  const [f, setF] = useState<AcceptanceInput>(blank);
  useEffect(() => {
    if (open) setF({ ...blank, signedOn: todayISO() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const ok = f.signerName.trim() && f.signerTitle.trim() && /^\S+@\S+\.\S+$/.test(f.signerEmail) && f.documentReference.trim().length >= 4 && f.signedOn <= todayISO() && (!issuedAt || f.signedOn >= issuedAt);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record customer acceptance"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ok} loading={loading} onClick={() => onConfirm(f)}>
            Record acceptance
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Signed by" htmlFor="acc-name" required>
          <Input id="acc-name" value={f.signerName} onChange={(e) => setF({ ...f, signerName: e.target.value })} />
        </Field>
        <Field label="Title" htmlFor="acc-title" required>
          <Input id="acc-title" value={f.signerTitle} onChange={(e) => setF({ ...f, signerTitle: e.target.value })} />
        </Field>
        <Field label="Email" htmlFor="acc-email" required>
          <Input id="acc-email" type="email" value={f.signerEmail} onChange={(e) => setF({ ...f, signerEmail: e.target.value })} />
        </Field>
        <Field label="Signed on" htmlFor="acc-date" required>
          <Input id="acc-date" type="date" value={f.signedOn} max={todayISO()} min={issuedAt ?? undefined} onChange={(e) => setF({ ...f, signedOn: e.target.value })} />
        </Field>
        <Field label="Authority to sign" htmlFor="acc-basis" className="sm:col-span-2">
          <Select id="acc-basis" value={f.authorityBasis} onChange={(e) => setF({ ...f, authorityBasis: e.target.value as AcceptanceInput["authorityBasis"] })}>
            {AUTHORITY_BASIS.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </Select>
        </Field>
        <Field label="Signed copy reference" htmlFor="acc-doc" required hint="E-signature envelope ID or file reference" className="sm:col-span-2">
          <Input id="acc-doc" value={f.documentReference} onChange={(e) => setF({ ...f, documentReference: e.target.value })} />
        </Field>
      </div>
      <p className="mt-3 text-xs leading-5 text-ink-muted">This creates the contract. Scrubbe countersigns it next; a different person from whoever prepared the quotation or records this.</p>
    </Modal>
  );
}
