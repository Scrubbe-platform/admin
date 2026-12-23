"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, CircleDashed, Plus } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { CommercialStatus, HistoryList, LoadFailed, Notice, NoteDialog, NumberInput } from "@/components/commercial/parts";
import { KeyValues, PageBody, Section } from "@/components/console/kit";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, Card, Field, Select, Textarea } from "@/components/ui/primitives";
import { Modal, TableSkeleton } from "@/components/ui/states";
import { useCommercialAccess, useCommercialMutation, useContract } from "@/hooks/useCommercial";
import * as api from "@/lib/api/commercial";
import { BANK_FIELD_LABEL, BANK_FIELDS } from "@/lib/commercial/bank";
import { AGENTS, DEPLOYMENT, GOVERNANCE, governanceName, agentName, INTEGRATIONS, PACKAGE_LABEL, RETENTION, SUPPORT } from "@/lib/commercial/catalogue";
import { balance, collections, ENTITLEMENT_KIND_LABEL, entitlementName, invoiceDisplay, liveOverrides, renewalInfo, UNIT_KINDS } from "@/lib/commercial/lifecycle";
import type { Contract, ContractDetail, EntitlementKind } from "@/lib/commercial/types";
import { formatCount, formatDay, formatMoney, formatMonth, todayISO } from "@/lib/commercial/util";

export default function ContractPage() {
  const { id } = useParams<{ id: string }>();
  const c = useContract(id);
  if (c.isError)
    return (
      <>
        <PageHeader title="Contract" />
        <PageBody>
          <Card>
            <LoadFailed error={c.error} onRetry={() => c.refetch()} title="No contract to show" body="A contract is created when a customer accepts a quotation." />
          </Card>
        </PageBody>
      </>
    );
  if (!c.data)
    return (
      <>
        <PageHeader title="Contract" />
        <PageBody>
          <Card>
            <TableSkeleton rows={8} />
          </Card>
        </PageBody>
      </>
    );
  return <ContractView detail={c.data} />;
}

function ContractView({ detail }: { detail: ContractDetail }) {
  const router = useRouter();
  const { contract: c, collectionsPolicy } = detail;
  const { can, actor } = useCommercialAccess();
  const today = todayISO();
  const col = collections(c, collectionsPolicy, today);
  const renewal = renewalInfo(c, today);
  const m = (n: number) => formatMoney(n, c.config.currency);
  const [dialog, setDialog] = useState<null | "suspend" | "reinstate" | "notice" | "override">(null);
  const [instructionsFor, setInstructionsFor] = useState<string | null>(null);

  const countersign = useCommercialMutation(() => api.countersignContract(c.id), { success: "Countersigned. Service starts on the start date." });
  const suspend = useCommercialMutation((reason: string) => api.suspendContract(c.id, reason), { success: "Suspended. Accounts payable has been told why.", onSuccess: () => setDialog(null) });
  const reinstate = useCommercialMutation((reason: string) => api.reinstateContract(c.id, reason), { success: "Suspension lifted.", onSuccess: () => setDialog(null) });
  const notice = useCommercialMutation((reason: string) => api.recordNonRenewal(c.id, reason), { success: "Notice recorded.", onSuccess: () => setDialog(null) });
  const milestone = useCommercialMutation((i: number) => api.completeMilestone(c.id, i), { success: "Milestone recorded." });
  const renew = useCommercialMutation(() => api.prepareRenewal(c.id), { success: "Renewal quotation created.", onSuccess: (d) => router.push(`/quotations/${d.quotation.id}`) });

  const ownQuote = !!actor && (actor.id === c.acceptance.recordedBy.id);

  return (
    <>
      <PageHeader
        title={`${c.reference} · ${c.accountName}`}
        description={`${c.kind === "renewal" ? "Renewal" : "New business"} from ${c.quotationReference} v${c.quoteVersion} · ${PACKAGE_LABEL[c.config.package]} · ${formatDay(c.startDate)} – ${formatDay(c.endDate)}`}
        actions={
          <>
            <CommercialStatus status={c.status} />
            {!c.countersignature && can("commercial.approve") ? (
              <Button variant="primary" loading={countersign.isPending} disabled={!c.workspace || ownQuote} title={ownQuote ? "You recorded the acceptance, so someone else must countersign" : !c.workspace ? "Link a workspace first" : undefined} onClick={() => countersign.mutate(undefined)}>
                Countersign
              </Button>
            ) : null}
            {c.status === "active" && col.suspendEligible && can("finance.manage") ? (
              <Button variant="danger" onClick={() => setDialog("suspend")}>
                Suspend for non-payment
              </Button>
            ) : null}
            {c.status === "suspended" && can("finance.manage") ? <Button onClick={() => setDialog("reinstate")}>Lift suspension</Button> : null}
          </>
        }
      />
      <PageBody>
        <Link href="/contracts" className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> All contracts
        </Link>

        {c.suspension ? (
          <Notice tone="danger">
            Suspended {new Date(c.suspension.since).toLocaleDateString("en-GB")} by {c.suspension.by.name}: {c.suspension.reason}. It lifts automatically once nothing is {collectionsPolicy.suspendAfterDays} days overdue.
          </Notice>
        ) : col.suspendEligible ? (
          <Notice tone="danger">
            {m(col.overdueAmount)} is overdue; the oldest invoice is {col.maxDaysOverdue} days late. Service may now be suspended, with a reason.
          </Notice>
        ) : col.overdue.length ? (
          <Notice tone="caution">
            {m(col.overdueAmount)} is overdue. Reminders go {collectionsPolicy.reminderDays.join(", ")} days after the due date. Suspension becomes possible on {formatDay(col.eligibleOn)}.
          </Notice>
        ) : null}

        <div className="grid gap-3 lg:grid-cols-2">
          <Section title="Go-live" description="Service starts on the start date once both sides have signed. Payment and delivery milestones never hold it up.">
            <ul className="divide-y divide-line">
              <Gate ok label="Customer signature" detail={`${c.acceptance.signerName}, ${c.acceptance.signerTitle}, ${formatDay(c.acceptance.signedOn)} · ${c.acceptance.documentReference}`} />
              <Gate ok={!!c.countersignature} label="Scrubbe countersignature" detail={c.countersignature ? `${c.countersignature.by.name}, ${new Date(c.countersignature.at).toLocaleDateString("en-GB")}` : "Waiting. Someone other than the person who prepared the quotation or recorded the acceptance."} />
              <Gate ok={!!c.workspace} label="Workspace linked" detail={c.workspace ? c.workspace.name : <Link href={`/accounts/${c.accountId}`} className="text-signal-strong hover:underline">Link one on the account</Link>} />
              <Gate ok={today >= c.startDate} label="Start date" detail={formatDay(c.startDate)} />
            </ul>
          </Section>
          <Section title="Delivery milestones" description="Tracked for the customer. They don't gate billing or service.">
            {c.milestones.length === 0 ? (
              <p className="px-4 py-4 text-sm text-ink-muted">None. {c.kind === "renewal" ? "A renewal continues the existing service." : ""}</p>
            ) : (
              <ul className="divide-y divide-line">
                {c.milestones.map((ms, i) => (
                  <li key={ms.name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span className="flex items-center gap-2">
                      {ms.doneAt ? <CheckCircle2 className="h-4 w-4 text-live" /> : <CircleDashed className="h-4 w-4 text-ink-faint" />}
                      <span className="text-ink">{ms.name}</span>
                      {ms.doneAt ? <span className="text-xs text-ink-faint">{ms.doneBy?.name}, {new Date(ms.doneAt).toLocaleDateString("en-GB")}</span> : null}
                    </span>
                    {!ms.doneAt && can("commercial.quote") ? (
                      <Button size="sm" variant="ghost" loading={milestone.isPending} onClick={() => milestone.mutate(i)}>
                        Mark complete
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <Section title="Terms">
            <KeyValues
              rows={[
                ["Monthly recurring", m(c.pricing.mrr)],
                ["Contract value", `${m(c.pricing.tcv)} over ${c.pricing.termMonths} months`],
                ["Billing", `${c.config.billing === "annual" ? "Annually" : c.config.billing === "quarterly" ? "Quarterly" : "Monthly"} in advance, ${c.config.paymentTermsDays} days to pay`],
                ["Tax", `${c.pricing.tax.label}. ${c.pricing.tax.note}`],
                ["Overage rates", `${m(c.pricing.overageRates.incident)} an incident, ${m(c.pricing.overageRates.execution)} an execution, billed monthly in arrears`],
                ["Purchase order", c.account.poRequired ? c.account.poNumber || "Required" : "Not required"],
                ["Invoiced by", "Scrubbe Inc."],
              ]}
            />
          </Section>
          <Section
            title="Renewal"
            actions={
              <>
                {renewal.due && !detail.renewalQuotationId && can("commercial.quote") ? (
                  <Button size="sm" variant="primary" loading={renew.isPending} onClick={() => renew.mutate(undefined)}>
                    Prepare renewal quotation
                  </Button>
                ) : null}
                {detail.renewalQuotationId ? (
                  <Link href={`/quotations/${detail.renewalQuotationId}`}>
                    <Button size="sm">Open renewal quotation</Button>
                  </Link>
                ) : null}
                {!c.nonRenewal && !c.renewedByContractId && c.status !== "ended" && can("commercial.quote") ? (
                  <Button size="sm" variant="ghost" onClick={() => setDialog("notice")}>
                    Record notice
                  </Button>
                ) : null}
              </>
            }
          >
            <p className="px-4 py-3 text-sm leading-6 text-ink">{renewal.summary}</p>
            <p className="border-t border-line px-4 py-2.5 text-xs leading-5 text-ink-muted">
              A renewal starts the day after this contract ends, with no new gates, so service carries straight on. {renewal.daysToEnd >= 0 ? `${renewal.daysToEnd} days to go.` : ""}
            </p>
            {c.renewedByContractId ? (
              <p className="border-t border-line px-4 py-2.5 text-sm">
                <Link href={`/contracts/${c.renewedByContractId}`} className="text-signal-strong hover:underline">
                  Continues as {c.renewedByContractId}
                </Link>
              </p>
            ) : null}
            {c.renewsContractId ? (
              <p className="border-t border-line px-4 py-2.5 text-sm">
                <Link href={`/contracts/${c.renewsContractId}`} className="text-signal-strong hover:underline">
                  Renews {c.renewsContractId}
                </Link>
              </p>
            ) : null}
          </Section>
        </div>

        <Section title="Invoices" description="Raised in Billing on their issue date from Scrubbe Inc., in the contract currency. Overage is invoiced separately, monthly in arrears.">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-ink-faint">
                  <th className="px-4 py-2 font-normal">Reference</th>
                  <th className="px-4 py-2 font-normal">Covers</th>
                  <th className="px-4 py-2 font-normal">Issued</th>
                  <th className="px-4 py-2 font-normal">Due</th>
                  <th className="px-4 py-2 text-right font-normal">Total</th>
                  <th className="px-4 py-2 text-right font-normal">Balance</th>
                  <th className="px-4 py-2 font-normal">Status</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[...c.invoices]
                  .sort((a, b) => (a.issueDate < b.issueDate ? -1 : 1))
                  .map((i) => {
                    const d = invoiceDisplay(i, today);
                    return (
                      <tr key={i.id} className="align-top">
                        <td className="px-4 py-2">
                          <p className="font-mono text-xs text-ink">{i.reference || "Not issued yet"}</p>
                          <p className="text-2xs text-ink-faint">{i.kind === "overage" ? "Overage" : "Scheduled"}</p>
                        </td>
                        <td className="px-4 py-2 text-ink-muted">{i.kind === "overage" ? formatMonth(i.periodFrom.slice(0, 7)) : i.periodFrom === i.periodTo ? "One-time fees" : `${formatDay(i.periodFrom)} – ${formatDay(i.periodTo)}`}</td>
                        <td className="px-4 py-2">{formatDay(i.issueDate)}</td>
                        <td className="px-4 py-2">{formatDay(i.dueDate)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{m(i.gross)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{i.state === "scheduled" ? "—" : m(balance(i))}</td>
                        <td className="px-4 py-2">
                          <CommercialStatus status={d} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-right">
                          {i.state === "issued" || i.state === "part_paid" ? (
                            <Button size="sm" variant="ghost" onClick={() => setInstructionsFor(i.id)}>
                              How to pay
                            </Button>
                          ) : null}
                          {i.billingInvoiceId && c.workspace ? (
                            <Link href={`/workspaces/${c.workspace.id}`} className="ml-1 text-xs text-signal-strong hover:underline">
                              In Billing
                            </Link>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </Section>

        <Usage contract={c} />
        <Entitlements contract={c} onRequest={() => setDialog("override")} />

        <Section title="History">
          <HistoryList entries={c.history} />
        </Section>
      </PageBody>

      <NoteDialog
        open={dialog === "suspend"}
        onClose={() => setDialog(null)}
        title={`Suspend ${c.accountName} for non-payment?`}
        body={`Members can't use the workspace until it is lifted. It lifts by itself once nothing is ${collectionsPolicy.suspendAfterDays} days overdue. The reason goes to their accounts payable contact.`}
        label="Reason"
        danger
        confirmLabel="Suspend"
        loading={suspend.isPending}
        onConfirm={(r) => suspend.mutate(r)}
      />
      <NoteDialog open={dialog === "reinstate"} onClose={() => setDialog(null)} title="Lift the suspension" label="Reason, for example the payment plan agreed" confirmLabel="Lift suspension" loading={reinstate.isPending} onConfirm={(r) => reinstate.mutate(r)} />
      <NoteDialog
        open={dialog === "notice"}
        onClose={() => setDialog(null)}
        title="Record notice of non-renewal"
        body={`The contract will end on ${formatDay(c.endDate)} and won't renew automatically.`}
        label="Who gave notice, when and why"
        danger
        confirmLabel="Record notice"
        loading={notice.isPending}
        onConfirm={(r) => notice.mutate(r)}
      />
      <OverrideDialog open={dialog === "override"} onClose={() => setDialog(null)} contract={c} />
      <InstructionsDialog contractId={c.id} invoiceId={instructionsFor} onClose={() => setInstructionsFor(null)} />
    </>
  );
}

function Gate({ ok, label, detail }: { ok: boolean; label: string; detail: ReactNode }) {
  return (
    <li className="flex gap-3 px-4 py-2.5 text-sm">
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-live" /> : <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-caution" />}
      <div>
        <p className="text-ink">{label}</p>
        <p className="text-xs text-ink-muted">{detail}</p>
      </div>
    </li>
  );
}

function Usage({ contract: c }: { contract: Contract }) {
  const m = (n: number) => formatMoney(n, c.config.currency);
  const ref = (id: string | null) => c.invoices.find((i) => i.id === id)?.reference ?? "";
  return (
    <Section title="Usage and overage" description="Each month closes on the 1st and is kept as it was. Overage is the usage above that month's allowance, at the contract's rates.">
      {c.usage.length === 0 ? (
        <p className="px-4 py-4 text-sm text-ink-muted">No usage yet. Metering starts on the start date.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-ink-faint">
                <th className="px-4 py-2 font-normal">Month</th>
                <th className="px-4 py-2 text-right font-normal">Incidents</th>
                <th className="px-4 py-2 text-right font-normal">Executions</th>
                <th className="px-4 py-2 text-right font-normal">Peak concurrency</th>
                <th className="px-4 py-2 text-right font-normal">Overage</th>
                <th className="px-4 py-2 font-normal">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {c.usage.map((u) => {
                const al = u.allowance ?? { incidents: c.entitlements.incidents, executions: c.entitlements.executions };
                return (
                  <tr key={u.month}>
                    <td className="px-4 py-2">{formatMonth(u.month)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <span className={u.incidents > al.incidents ? "text-caution" : undefined}>{formatCount(u.incidents)}</span>
                      <span className="text-ink-faint"> / {formatCount(al.incidents)}</span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <span className={u.executions > al.executions ? "text-caution" : undefined}>{formatCount(u.executions)}</span>
                      <span className="text-ink-faint"> / {formatCount(al.executions)}</span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {u.peakConcurrency} <span className="text-ink-faint">/ {c.entitlements.concurrency}</span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {u.overage ? (u.overage.amount ? <span title={ref(u.overage.invoiceId)}>{m(u.overage.amount)}</span> : <span className="text-ink-faint">None</span>) : <span className="text-ink-faint">Open</span>}
                    </td>
                    <td className="px-4 py-2">
                      <CommercialStatus status={u.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function Entitlements({ contract: c, onRequest }: { contract: Contract; onRequest: () => void }) {
  const { can, actor } = useCommercialAccess();
  const today = todayISO();
  const e = c.entitlements;
  const live = liveOverrides(c, today);
  const [decide, setDecide] = useState<{ id: string; approve: boolean } | null>(null);
  const [revoke, setRevoke] = useState<string | null>(null);
  const decision = useCommercialMutation(({ id, approve, note }: { id: string; approve: boolean; note: string }) => api.decideOverride(id, approve, note), { success: "Decision recorded.", onSuccess: () => setDecide(null) });
  const end = useCommercialMutation(({ id, reason }: { id: string; reason: string }) => api.revokeOverride(id, reason), { success: "Override ended.", onSuccess: () => setRevoke(null) });

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Section title="Entitlements" description="What the contract grants. Nothing else is allowed unless an approved override says so.">
        <KeyValues
          rows={[
            ["Incidents a month", formatCount(e.incidents)],
            ["Agent executions a month", `${formatCount(e.executions)}${e.executionCap ? `, hard stop at ${formatCount(e.executionCap)}` : ", no hard stop"}`],
            ["Concurrent executions", String(e.concurrency)],
            ["Agents", e.agents.map(agentName).join(", ") || "—"],
            ["Integrations", e.integrations.join(", ") || "—"],
            ["Governance", e.governance.map(governanceName).join(", ")],
            ["Deployment", DEPLOYMENT[e.deployment][0]],
            ["Support", SUPPORT[e.support][0]],
            ["Evidence retention", RETENTION[e.retention]],
          ]}
        />
      </Section>
      <Section
        title="Overrides"
        description="Temporary, up to 30 days, and decided by someone other than the requester. For longer, amend the contract."
        actions={
          can("commercial.quote") && (c.status === "active" || c.status === "suspended") ? (
            <Button size="sm" onClick={onRequest}>
              <Plus className="h-3.5 w-3.5" /> Request
            </Button>
          ) : null
        }
      >
        {c.overrides.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-muted">None.</p>
        ) : (
          <ul className="divide-y divide-line">
            {c.overrides.map((o) => (
              <li key={o.id} className="px-4 py-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-ink">
                    {UNIT_KINDS.includes(o.kind) ? `${formatCount(o.quantity)} more ${ENTITLEMENT_KIND_LABEL[o.kind].toLowerCase()}` : entitlementName(o.kind, o.item)}
                    <span className="text-ink-faint"> · {o.days} days</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <CommercialStatus status={live.includes(o) ? "active" : o.status} />
                    {o.status === "pending" && can("commercial.approve") && o.requestedBy.id !== actor?.id ? (
                      <>
                        <Button size="sm" variant="primary" onClick={() => setDecide({ id: o.id, approve: true })}>
                          Approve
                        </Button>
                        <Button size="sm" onClick={() => setDecide({ id: o.id, approve: false })}>
                          Refuse
                        </Button>
                      </>
                    ) : null}
                    {live.includes(o) && can("commercial.approve") ? (
                      <Button size="sm" variant="ghost" onClick={() => setRevoke(o.id)}>
                        End now
                      </Button>
                    ) : null}
                  </div>
                </div>
                <p className="text-xs text-ink-muted">{o.reason}</p>
                <p className="text-2xs text-ink-faint">
                  Asked by {o.requestedBy.name}
                  {o.decidedBy ? ` · ${o.status} by ${o.decidedBy.name}` : ""}
                  {o.until ? ` · until ${formatDay(o.until)}` : ""}
                  {o.note ? ` · “${o.note}”` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <NoteDialog
        open={!!decide}
        onClose={() => setDecide(null)}
        title={decide?.approve ? "Approve override" : "Refuse override"}
        minLength={decide?.approve ? 0 : 5}
        danger={!decide?.approve}
        confirmLabel={decide?.approve ? "Approve" : "Refuse"}
        loading={decision.isPending}
        onConfirm={(note) => decide && decision.mutate({ ...decide, note })}
      />
      <NoteDialog open={!!revoke} onClose={() => setRevoke(null)} title="End this override now" label="Reason" danger confirmLabel="End override" loading={end.isPending} onConfirm={(reason) => revoke && end.mutate({ id: revoke, reason })} />
    </div>
  );
}

const KIND_OPTIONS: EntitlementKind[] = ["agent", "integration", "governance", "incidents", "executions", "concurrency"];

function OverrideDialog({ open, onClose, contract: c }: { open: boolean; onClose: () => void; contract: Contract }) {
  const [kind, setKind] = useState<EntitlementKind>("agent");
  const [item, setItem] = useState("");
  const [quantity, setQuantity] = useState(100);
  const [days, setDays] = useState(14);
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (open) {
      setKind("agent");
      setItem("");
      setReason("");
      setDays(14);
    }
  }, [open]);
  const unit = UNIT_KINDS.includes(kind);
  const choices: Array<[string, string]> =
    kind === "agent"
      ? AGENTS.filter(([k]) => !c.entitlements.agents.includes(k)).map(([k, l]) => [k, l])
      : kind === "governance"
        ? GOVERNANCE.filter(([k]) => !c.entitlements.governance.includes(k)).map(([k, l]) => [k, l])
        : INTEGRATIONS.filter((i) => !c.entitlements.integrations.includes(i)).map((i) => [i, i]);
  const req = useCommercialMutation(() => api.requestOverride(c.id, { kind, item, quantity, days, reason }), { success: "Override requested. Someone else decides it.", onSuccess: onClose });
  const ok = (unit ? quantity > 0 : !!item) && days >= 1 && days <= 30 && reason.trim().length >= 10;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Request an entitlement override"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ok} loading={req.isPending} onClick={() => req.mutate(undefined)}>
            Request
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="What" htmlFor="ov-kind">
          <Select id="ov-kind" value={kind} onChange={(e) => { setKind(e.target.value as EntitlementKind); setItem(""); }}>
            {KIND_OPTIONS.map((k) => (
              <option key={k} value={k}>
                {ENTITLEMENT_KIND_LABEL[k]}
              </option>
            ))}
          </Select>
        </Field>
        {unit ? (
          <Field label="How many more" htmlFor="ov-qty">
            <NumberInput id="ov-qty" value={quantity} min={1} onChange={setQuantity} />
          </Field>
        ) : (
          <Field label="Which" htmlFor="ov-item">
            <Select id="ov-item" value={item} onChange={(e) => setItem(e.target.value)}>
              <option value="">Choose…</option>
              {choices.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="For" htmlFor="ov-days" hint="1 to 30 days">
          <NumberInput id="ov-days" value={days} min={1} max={30} suffix="days" onChange={setDays} />
        </Field>
        <Field label="Why" htmlFor="ov-reason" required className="sm:col-span-2">
          <Textarea id="ov-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="At least 10 characters" />
        </Field>
      </div>
    </Modal>
  );
}

function InstructionsDialog({ contractId, invoiceId, onClose }: { contractId: string; invoiceId: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ["commercial", "instructions", contractId, invoiceId], queryFn: () => api.fetchInstructions(contractId, invoiceId!), enabled: !!invoiceId });
  const p = q.data;
  return (
    <Modal open={!!invoiceId} onClose={onClose} title="Payment instructions" wide>
      {q.isError ? (
        <LoadFailed error={q.error} title="No payment instructions yet" body="They appear once the invoice is issued and there is a confirmed bank account in its currency." />
      ) : !p ? (
        <TableSkeleton rows={6} columns={2} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm leading-6 text-ink-muted">
            Pay {formatMoney(p.amount, p.currency)} to {p.payee} by {formatDay(p.dueDate)}, by {p.rails}. Quote the reference so the payment can be matched.
          </p>
          <KeyValues
            rows={[
              ["Reference", <span key="r" className="font-mono">{p.reference}</span>],
              ...(p.currency === "GBP" ? ([["Bacs / Faster Payments reference", <span key="s" className="font-mono">{p.shortReference}</span>]] as Array<[string, ReactNode]>) : []),
              ...(p.poNumber ? ([["Purchase order", p.poNumber]] as Array<[string, ReactNode]>) : []),
              ...BANK_FIELDS[p.currency].filter((f) => p.bank[f]).map((f) => [BANK_FIELD_LABEL[f], <span key={f} className="font-mono">{p.bank[f]}</span>] as [string, ReactNode]),
            ]}
          />
          <p className="text-xs leading-5 text-ink-muted">
            These details were confirmed by {p.bank.verifiedBy.name} on {new Date(p.bank.verifiedAt).toLocaleDateString("en-GB")}. Scrubbe never changes its bank details by email; any change goes through two people.
          </p>
        </div>
      )}
    </Modal>
  );
}
