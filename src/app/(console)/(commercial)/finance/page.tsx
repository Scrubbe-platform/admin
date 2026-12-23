"use client";

import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { CommercialStatus, LoadFailed, Notice, NoteDialog, NumberInput, PercentInput } from "@/components/commercial/parts";
import { DraftBar, useDraftState, VersionHistory } from "@/components/commercial/SettingsDraft";
import { FilterTabs, KeyValues, PageBody, Section } from "@/components/console/kit";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, Card, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Modal, TableSkeleton } from "@/components/ui/states";
import { useBankRegister, useCommercialAccess, useCommercialMutation, useFinance } from "@/hooks/useCommercial";
import * as api from "@/lib/api/commercial";
import { BANK_FIELD_LABEL, BANK_FIELDS, bankErrors, blankBankDetails, mask, RAILS } from "@/lib/commercial/bank";
import { COUNTRIES } from "@/lib/commercial/catalogue";
import { financeErrors } from "@/lib/commercial/settings";
import { CURRENCIES, type BankDetails, type Currency, type FinanceData, type TaxRule, type TaxTreatment } from "@/lib/commercial/types";
import { daysBetween, formatDay, todayISO } from "@/lib/commercial/util";

type Tab = "tax" | "fx" | "entity" | "collections" | "bank" | "versions";

const TREATMENT: Record<TaxTreatment, string> = {
  charge: "Charge, under Scrubbe's registration",
  reverse: "Reverse charge, needs the customer's tax ID",
  none: "Don't charge",
};

export default function FinancePage() {
  return (
    <Suspense>
      <Finance />
    </Suspense>
  );
}

function Finance() {
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "tax");
  const settings = useFinance();
  const { can } = useCommercialAccess();
  const s = useDraftState(settings.data);
  const w = s.work;
  const editable = can("finance.manage") && s.draft?.status !== "pending";
  const set = (patch: Partial<FinanceData>) => w && s.setWork({ ...w, ...patch });

  return (
    <>
      <PageHeader
        title="Finance settings"
        description="Scrubbe Inc. contracts with, invoices and is paid by every customer. Tax, exchange rates and collections are versioned and published by two people; bank details have their own two-person check."
      />
      <PageBody>
        <FilterTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "tax", label: "Tax" },
            { value: "fx", label: "Currency" },
            { value: "entity", label: "Legal entity" },
            { value: "collections", label: "Collections" },
            { value: "bank", label: "Bank accounts" },
            { value: "versions", label: "Versions" },
          ]}
        />
        {tab === "bank" ? (
          <Banks />
        ) : settings.isError ? (
          <Card>
            <LoadFailed
              error={settings.error}
              onRetry={() => settings.refetch()}
              title="No finance settings yet"
              body="Tax rules, exchange rates, the legal entity and collections will appear here once the first version is published."
            />
          </Card>
        ) : !settings.data || !w ? (
          <Card>
            <TableSkeleton rows={8} />
          </Card>
        ) : (
          <>
            {tab !== "versions" ? (
              <DraftBar
                what="finance settings"
                cap="finance.manage"
                live={s.live}
                draft={s.draft}
                work={w}
                dirty={s.dirty}
                reset={s.reset}
                errors={financeErrors(w)}
                api={{ save: api.saveFinanceDraft, request: (note) => api.requestFinancePublish(note), withdraw: api.withdrawFinanceRequest, publish: api.publishFinance, discard: api.discardFinanceDraft }}
              />
            ) : null}
            {tab === "tax" ? <TaxRules rules={w.tax} onChange={(tax) => set({ tax })} disabled={!editable} /> : null}
            {tab === "fx" ? (
              <Section title="Exchange rates" description="Catalogue prices are in USD. A quotation in another currency converts at the rate in the finance version it is priced on, and can't be submitted on a stale rate.">
                <div className="grid gap-3 px-4 py-4 sm:grid-cols-3">
                  {(["GBP", "EUR"] as const).map((cur) => (
                    <Field key={cur} label={`${cur} per 1 USD`} htmlFor={`fx-${cur}`} hint={`As of ${formatDay(w.fx[cur].asOf)}, ${daysBetween(w.fx[cur].asOf, todayISO())} days old`}>
                      <CommitInput
                        id={`fx-${cur}`}
                        disabled={!editable}
                        value={(w.fx[cur].ratePerUsd / 10_000).toFixed(4)}
                        onCommit={(text) => {
                          const n = Number(text);
                          if (!Number.isFinite(n) || n <= 0) return false;
                          set({ fx: { ...w.fx, [cur]: { ...w.fx[cur], ratePerUsd: Math.round(n * 10_000) } } });
                          return true;
                        }}
                      />
                    </Field>
                  ))}
                  <Field label="Rate source" htmlFor="fx-src">
                    <Input id="fx-src" disabled={!editable} value={w.fx.GBP.source} onChange={(e) => set({ fx: { GBP: { ...w.fx.GBP, source: e.target.value }, EUR: { ...w.fx.EUR, source: e.target.value } } })} />
                  </Field>
                  <Field label="Buffer on converted prices" htmlFor="fx-buf">
                    <PercentInput id="fx-buf" value={w.fxBufferBps} disabled={!editable} onChange={(n) => set({ fxBufferBps: n })} />
                  </Field>
                  <Field label="Oldest rate a quotation may use" htmlFor="fx-age">
                    <NumberInput id="fx-age" value={w.fxMaxAgeDays} min={1} max={365} suffix="days" disabled={!editable} onChange={(n) => set({ fxMaxAgeDays: n })} />
                  </Field>
                </div>
                <p className="border-t border-line px-4 py-2.5 text-xs text-ink-muted">A changed rate is dated the day it is published.</p>
              </Section>
            ) : null}
            {tab === "entity" ? (
              <Section title="Scrubbe Inc." description="The one contracting entity. It invoices in any currency it holds a verified bank account for.">
                <div className="grid gap-3 px-4 py-4 sm:grid-cols-2">
                  <Field label="Legal name" htmlFor="en-name">
                    <Input id="en-name" disabled value={w.entity.legalName} />
                  </Field>
                  <Field label="Jurisdiction" htmlFor="en-jur">
                    <Input id="en-jur" disabled={!editable} value={w.entity.jurisdiction} onChange={(e) => set({ entity: { ...w.entity, jurisdiction: e.target.value } })} />
                  </Field>
                  <Field label="Registered address" htmlFor="en-addr" className="sm:col-span-2">
                    <Input id="en-addr" disabled={!editable} value={w.entity.registeredAddress} onChange={(e) => set({ entity: { ...w.entity, registeredAddress: e.target.value } })} />
                  </Field>
                  <Field label="Tax registrations" htmlFor="en-tax" hint="Comma-separated, for invoices">
                    <Input id="en-tax" disabled={!editable} value={w.entity.taxIds.join(", ")} onChange={(e) => set({ entity: { ...w.entity, taxIds: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) } })} />
                  </Field>
                  <Field label="Invoice prefix" htmlFor="en-prefix" hint="Starts every payment reference">
                    <Input id="en-prefix" disabled={!editable} value={w.entity.invoicePrefix} onChange={(e) => set({ entity: { ...w.entity, invoicePrefix: e.target.value.toUpperCase() } })} />
                  </Field>
                  <Field label="Billing contact email" htmlFor="en-email">
                    <Input id="en-email" disabled={!editable} value={w.entity.billingEmail} onChange={(e) => set({ entity: { ...w.entity, billingEmail: e.target.value } })} />
                  </Field>
                  <Field label="Standard payment terms" htmlFor="en-terms">
                    <NumberInput id="en-terms" value={w.entity.standardTermsDays} max={120} suffix="days" disabled={!editable} onChange={(n) => set({ entity: { ...w.entity, standardTermsDays: n } })} />
                  </Field>
                </div>
              </Section>
            ) : null}
            {tab === "collections" ? (
              <Section title="Collections" description="Overdue invoices get reminders. Once one is far enough overdue, finance may suspend service with a reason. Paying lifts it.">
                <div className="grid gap-3 px-4 py-4 sm:grid-cols-2">
                  <Field label="Reminders, days after the due date" htmlFor="co-rem" hint="Comma-separated, increasing">
                    <CommitInput
                      id="co-rem"
                      disabled={!editable}
                      value={w.collections.reminderDays.join(", ")}
                      onCommit={(text) => {
                        const parts = text.split(",").map((x) => x.trim()).filter(Boolean);
                        const days = parts.map(Number);
                        if (days.some((n) => !Number.isInteger(n) || n <= 0)) return false;
                        set({ collections: { ...w.collections, reminderDays: days } });
                        return true;
                      }}
                    />
                  </Field>
                  <Field label="Suspension allowed after" htmlFor="co-sus">
                    <NumberInput id="co-sus" value={w.collections.suspendAfterDays} min={1} max={180} suffix="days overdue" disabled={!editable} onChange={(n) => set({ collections: { ...w.collections, suspendAfterDays: n } })} />
                  </Field>
                </div>
              </Section>
            ) : null}
            {tab === "versions" ? (
              <Section title="Published versions">
                <VersionHistory settings={settings.data} />
              </Section>
            ) : null}
          </>
        )}
      </PageBody>
    </>
  );
}

/** Text that is parsed when the field loses focus. Unparseable input snaps back; Undo resets it. */
function CommitInput({ id, value, disabled, onCommit }: { id: string; value: string; disabled: boolean; onCommit: (text: string) => boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <Input id={id} value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} onBlur={() => !onCommit(text) && setText(value)} />;
}

function TaxRules({ rules, onChange, disabled }: { rules: TaxRule[]; onChange: (r: TaxRule[]) => void; disabled: boolean }) {
  const set = (i: number, patch: Partial<TaxRule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Section
      title="Tax rules"
      description="Matched on the customer's country, or country and state. Charging needs Scrubbe Inc.'s registration number there; a reverse charge needs the customer's tax ID. Without them a quotation is blocked rather than taxed wrongly."
      actions={
        !disabled ? (
          <Button size="sm" onClick={() => onChange([...rules, { id: `T-${Date.now()}`, country: "United States", region: "", name: "Sales tax", rateBps: 0, treatment: "charge", registrationNumber: "", servicesTaxable: true, note: "" }])}>
            <Plus className="h-3.5 w-3.5" /> Add rule
          </Button>
        ) : null
      }
    >
      <ul className="divide-y divide-line">
        {rules.map((r, i) => (
          <li key={r.id} className="grid gap-2 px-4 py-3 sm:grid-cols-6">
            <Field label="Country" htmlFor={`tx-c-${r.id}`}>
              <Select id={`tx-c-${r.id}`} value={r.country} disabled={disabled} onChange={(e) => set(i, { country: e.target.value })}>
                {[...new Set([...COUNTRIES, r.country])].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="State or region" htmlFor={`tx-r-${r.id}`} hint="Blank for the whole country">
              <Input id={`tx-r-${r.id}`} value={r.region ?? ""} disabled={disabled} onChange={(e) => set(i, { region: e.target.value || null })} />
            </Field>
            <Field label="Tax" htmlFor={`tx-n-${r.id}`}>
              <Input id={`tx-n-${r.id}`} value={r.name} disabled={disabled} onChange={(e) => set(i, { name: e.target.value })} />
            </Field>
            <Field label="Rate" htmlFor={`tx-rate-${r.id}`}>
              <PercentInput id={`tx-rate-${r.id}`} value={r.rateBps} disabled={disabled} onChange={(n) => set(i, { rateBps: n })} />
            </Field>
            <Field label="Treatment" htmlFor={`tx-t-${r.id}`} className="sm:col-span-2">
              <Select id={`tx-t-${r.id}`} value={r.treatment} disabled={disabled} onChange={(e) => set(i, { treatment: e.target.value as TaxTreatment })}>
                {Object.entries(TREATMENT).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
            {r.treatment === "charge" ? (
              <Field label="Scrubbe's registration number" htmlFor={`tx-reg-${r.id}`} className="sm:col-span-2" error={!r.registrationNumber?.trim() ? "Needed to charge tax" : undefined}>
                <Input id={`tx-reg-${r.id}`} value={r.registrationNumber ?? ""} disabled={disabled} onChange={(e) => set(i, { registrationNumber: e.target.value })} />
              </Field>
            ) : null}
            <Field label="Note" htmlFor={`tx-note-${r.id}`} className={r.treatment === "charge" ? "sm:col-span-3" : "sm:col-span-5"}>
              <Input id={`tx-note-${r.id}`} value={r.note} disabled={disabled} onChange={(e) => set(i, { note: e.target.value })} />
            </Field>
            <div className="flex items-end justify-between gap-2">
              <label className="flex items-center gap-2 pb-2 text-xs text-ink-muted">
                <input type="checkbox" className="h-4 w-4 accent-signal-strong" checked={r.servicesTaxable} disabled={disabled} onChange={(e) => set(i, { servicesTaxable: e.target.checked })} />
                Services taxable
              </label>
              {!disabled ? (
                <Button variant="ghost" size="sm" aria-label={`Remove ${r.country} rule`} onClick={() => onChange(rules.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Banks() {
  const reg = useBankRegister();
  const { can, actor } = useCommercialAccess();
  const manage = can("finance.manage");
  const [reveal, setReveal] = useState(false);
  const [proposing, setProposing] = useState<Currency | null>(null);
  const [deciding, setDeciding] = useState<{ id: string; approve: boolean } | null>(null);
  const decide = useCommercialMutation(({ id, approve, note }: { id: string; approve: boolean; note: string }) => api.decideBankChange(id, approve, note), {
    success: "Decision recorded.",
    onSuccess: () => setDeciding(null),
  });
  const withdraw = useCommercialMutation((id: string) => api.withdrawBankChange(id), { success: "Withdrawn." });

  if (reg.isError)
    return (
      <Card>
        <LoadFailed
          error={reg.error}
          onRetry={() => reg.refetch()}
          title="No bank accounts yet"
          body="Customers can be invoiced in a currency once finance has added an account for it and a second person has confirmed it."
        />
      </Card>
    );
  if (!reg.data)
    return (
      <Card>
        <TableSkeleton rows={6} />
      </Card>
    );
  const pending = reg.data.changes.filter((c) => c.status === "pending");
  const show = (v: string) => (reveal || !v ? v || "—" : mask(v));

  return (
    <>
      <Notice tone="caution">
        Customers pay into these accounts. A change only takes effect when a second finance person confirms it, having checked the details independently of whoever supplied them. Never accept new details by email alone.
      </Notice>
      {pending.length ? (
        <Section title="Waiting for confirmation">
          <ul className="divide-y divide-line">
            {pending.map((ch) => (
              <li key={ch.id} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-ink">
                    {ch.currency} · proposed by {ch.requestedBy.name}, {new Date(ch.requestedAt).toLocaleDateString("en-GB")}
                  </p>
                  {manage ? (
                    ch.requestedBy.id === actor?.id ? (
                      <Button size="sm" loading={withdraw.isPending} onClick={() => withdraw.mutate(ch.id)}>
                        Withdraw
                      </Button>
                    ) : (
                      <div className="flex gap-2">
                        <Button size="sm" variant="primary" onClick={() => setDeciding({ id: ch.id, approve: true })}>
                          Confirm
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => setDeciding({ id: ch.id, approve: false })}>
                          Reject
                        </Button>
                      </div>
                    )
                  ) : null}
                </div>
                <p className="text-xs text-ink-muted">How they were checked: {ch.how}</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs text-ink-faint">
                        <th className="py-1.5 pr-4 font-normal">Field</th>
                        <th className="py-1.5 pr-4 font-normal">Now</th>
                        <th className="py-1.5 font-normal">Proposed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {BANK_FIELDS[ch.currency].map((f) => {
                        const before = ch.previous?.[f] ?? "";
                        const after = ch.proposed[f];
                        return (
                          <tr key={f} className={before !== after ? "bg-caution-soft" : undefined}>
                            <td className="py-1.5 pr-4 text-ink-muted">{BANK_FIELD_LABEL[f]}</td>
                            <td className="py-1.5 pr-4 font-mono text-xs">{before || "—"}</td>
                            <td className="py-1.5 font-mono text-xs">{after || "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-3">
        {CURRENCIES.map((cur) => {
          const acct = reg.data.accounts.find((a) => a.currency === cur);
          return (
            <Section
              key={cur}
              title={`${cur} account`}
              description={acct ? RAILS[cur] : `None. Customers can't be invoiced in ${cur} until one is confirmed.`}
              actions={
                <>
                  {acct ? (
                    <Button size="sm" variant="ghost" aria-label={reveal ? "Hide numbers" : "Show numbers"} onClick={() => setReveal((r) => !r)}>
                      {reveal ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </Button>
                  ) : null}
                  {manage && !pending.some((p) => p.currency === cur) ? (
                    <Button size="sm" onClick={() => setProposing(cur)}>
                      {acct ? "Propose change" : "Add"}
                    </Button>
                  ) : null}
                </>
              }
            >
              {acct ? (
                <>
                  <KeyValues rows={BANK_FIELDS[cur].map((f) => [BANK_FIELD_LABEL[f], <span key={f} className="font-mono text-xs">{["accountNumber", "iban", "routingNumber", "wireRoutingNumber", "sortCode"].includes(f) ? show(acct[f]) : acct[f] || "—"}</span>])} />
                  <p className="border-t border-line px-4 py-2.5 text-2xs text-ink-faint">
                    Confirmed by {acct.verifiedBy.name}, {new Date(acct.verifiedAt).toLocaleDateString("en-GB")}. {acct.verifiedHow}
                  </p>
                </>
              ) : (
                <p className="px-4 py-4 text-sm text-ink-muted">
                  <CommercialStatus status="pending" /> {pending.some((p) => p.currency === cur) ? "A proposed account is waiting for confirmation." : "Not set up."}
                </p>
              )}
            </Section>
          );
        })}
      </div>

      <ProposeBank currency={proposing} current={proposing ? reg.data.accounts.find((a) => a.currency === proposing) ?? null : null} onClose={() => setProposing(null)} />
      <NoteDialog
        open={!!deciding}
        onClose={() => setDeciding(null)}
        title={deciding?.approve ? "Confirm the new bank details" : "Reject the change"}
        body={deciding?.approve ? "Only confirm after checking the details yourself, through a channel you trust that the proposer didn't give you." : undefined}
        label={deciding?.approve ? "How you verified them" : "Why"}
        minLength={10}
        danger={!deciding?.approve}
        confirmLabel={deciding?.approve ? "Confirm" : "Reject"}
        loading={decide.isPending}
        onConfirm={(note) => deciding && decide.mutate({ ...deciding, note })}
      />
    </>
  );
}

function ProposeBank({ currency, current, onClose }: { currency: Currency | null; current: BankDetails | null; onClose: () => void }) {
  const [d, setD] = useState<BankDetails>(blankBankDetails("USD"));
  const [how, setHow] = useState("");
  useEffect(() => {
    if (currency) {
      setD(current ? { ...current, currency } : { ...blankBankDetails(currency), holder: "Scrubbe Inc." });
      setHow("");
    }
  }, [currency, current]);
  const errors = currency ? bankErrors(d) : [];
  const propose = useCommercialMutation(() => api.proposeBankChange(d, how), { success: "Proposed. A second finance person must confirm it.", onSuccess: onClose });
  if (!currency) return null;
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`${current ? "Change" : "Add"} the ${currency} account`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={errors.length > 0 || how.trim().length < 20} loading={propose.isPending} onClick={() => propose.mutate(undefined)}>
            Propose
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {BANK_FIELDS[currency].map((f) => (
          <Field key={f} label={BANK_FIELD_LABEL[f]} htmlFor={`bk-${f}`}>
            <Input id={`bk-${f}`} value={d[f]} onChange={(e) => setD({ ...d, [f]: e.target.value })} className={["accountNumber", "iban", "routingNumber", "wireRoutingNumber", "sortCode", "swift"].includes(f) ? "font-mono" : undefined} />
          </Field>
        ))}
        <Field label="How you confirmed them" htmlFor="bk-how" required hint="Who you spoke to at the bank and on what number. At least 20 characters." className="sm:col-span-2">
          <Textarea id="bk-how" rows={3} value={how} onChange={(e) => setHow(e.target.value)} />
        </Field>
      </div>
      {errors.length ? (
        <div className="mt-3 text-xs text-danger">
          {errors.map((e) => (
            <p key={e}>{e}.</p>
          ))}
        </div>
      ) : null}
    </Modal>
  );
}
