"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { CheckboxList, MoneyInput, NumberInput, PercentInput } from "@/components/commercial/parts";
import { Button, Field, Input, Select, Textarea, Toggle } from "@/components/ui/primitives";
import { AGENTS, COUNTRIES, DEPLOYMENT, GOVERNANCE, INTEGRATIONS, MODELS, PACKAGE_LABEL, PACKAGES, PAID_GOVERNANCE, RETENTION, SERVICES, SUPPORT } from "@/lib/commercial/catalogue";
import { allowanceOf, unitPrice } from "@/lib/commercial/engine";
import { CURRENCIES, type Adjustment, type CatalogueData, type Currency, type FinanceData, type QuoteConfig } from "@/lib/commercial/types";
import { formatCount, formatMoney } from "@/lib/commercial/util";
import { cn } from "@/lib/cn";

interface FormProps {
  config: QuoteConfig;
  onChange: (next: QuoteConfig) => void;
  catalogue: CatalogueData;
  finance: FinanceData;
  disabled: boolean;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 border-t border-line px-4 py-4 first:border-t-0">
      <legend className="sr-only">{title}</legend>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{title}</h3>
      {children}
    </fieldset>
  );
}

/** Stage 2: what is being sold. */
export function ScopeForm({ config: c, onChange, catalogue, finance, disabled }: FormProps) {
  const set = <K extends keyof QuoteConfig>(k: K, v: QuoteConfig[K]) => onChange({ ...c, [k]: v });
  const P = (sku: string) => unitPrice(catalogue, finance, sku, c.currency);
  const al = allowanceOf(catalogue, c.package);

  return (
    <div>
      <Group title="Platform">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" role="radiogroup" aria-label="Package">
          {PACKAGES.map((p) => {
            const a = allowanceOf(catalogue, p);
            const on = c.package === p;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                onClick={() => set("package", p)}
                className={cn("rounded-card border p-3 text-left transition-colors disabled:cursor-not-allowed", on ? "border-signal bg-signal-soft" : "border-line hover:border-line-strong")}
              >
                <p className="font-semibold text-sm text-ink">{PACKAGE_LABEL[p]}</p>
                <p className="text-sm tabular-nums text-ink">{formatMoney(P(`pkg-${p}`), c.currency)}/mo</p>
                <p className="mt-1 text-2xs leading-4 text-ink-faint">
                  {formatCount(a.incidents)} incidents · {formatCount(a.executions)} executions · {a.concurrency} concurrent
                </p>
              </button>
            );
          })}
        </div>
      </Group>

      <Group title="Usage allowance">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Expected incidents a month" htmlFor="cf-inc-exp">
            <NumberInput id="cf-inc-exp" value={c.expectedIncidents} onChange={(n) => set("expectedIncidents", n)} disabled={disabled} />
          </Field>
          <Field label="Additional incidents" htmlFor="cf-inc-extra" hint={`${formatMoney(P("inc-extra"), c.currency)} each, steps of 50`}>
            <NumberInput id="cf-inc-extra" value={c.extraIncidents} step={50} onChange={(n) => set("extraIncidents", n)} disabled={disabled} />
          </Field>
          <Field label="Incident overage" hint="Billed monthly in arrears">
            <p className="py-2 text-sm tabular-nums text-ink">{formatMoney(P("inc-over"), c.currency)} per incident above {formatCount(al.incidents + c.extraIncidents)}</p>
          </Field>
          <Field label="Expected executions a month" htmlFor="cf-exe-exp">
            <NumberInput id="cf-exe-exp" value={c.expectedExecutions} onChange={(n) => set("expectedExecutions", n)} disabled={disabled} />
          </Field>
          <Field label="Additional execution blocks" htmlFor="cf-exe-extra" hint={`1,000 for ${formatMoney(P("exe-extra"), c.currency)}`}>
            <NumberInput id="cf-exe-extra" value={c.extraExecutionBlocks} onChange={(n) => set("extraExecutionBlocks", n)} disabled={disabled} />
          </Field>
          <Field label="Hard monthly execution limit" htmlFor="cf-exe-cap" hint="0 for none; above it runs stop">
            <NumberInput id="cf-exe-cap" value={c.executionCap} onChange={(n) => set("executionCap", n)} disabled={disabled} />
          </Field>
          <Field label="Additional concurrency" htmlFor="cf-con" hint={`${formatMoney(P("con-extra"), c.currency)} a slot`}>
            <NumberInput id="cf-con" value={c.extraConcurrency} onChange={(n) => set("extraConcurrency", n)} disabled={disabled} />
          </Field>
        </div>
      </Group>

      <Group title="Agents and integrations">
        <Field label="Agents">
          <CheckboxList options={AGENTS.map(([k, l]) => [k, l])} value={c.agents} onChange={(v) => set("agents", v)} disabled={disabled} />
        </Field>
        <Field label="Model provider" htmlFor="cf-model">
          <Select id="cf-model" value={c.model} disabled={disabled} onChange={(e) => set("model", e.target.value as QuoteConfig["model"])}>
            {Object.entries(MODELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
                {k === "regional" ? ` (${formatMoney(P("model-regional"), c.currency)}/mo)` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Supported integrations" hint="Included">
          <CheckboxList options={INTEGRATIONS.map((i) => [i, i] as [string, string])} value={c.integrations} onChange={(v) => set("integrations", v)} disabled={disabled} columns={3} />
        </Field>
        <Field label="Custom integrations" htmlFor="cf-custom" hint={`${formatMoney(P("svc-customint"), c.currency)} each, one-time. Comma-separated.`}>
          <Input
            id="cf-custom"
            disabled={disabled}
            value={c.customIntegrations.join(", ")}
            onChange={(e) => set("customIntegrations", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))}
            placeholder="Core banking event bus"
          />
        </Field>
      </Group>

      <Group title="Governance and security">
        <CheckboxList
          options={GOVERNANCE.map(([k, l]) => [k, PAID_GOVERNANCE.includes(k) ? (al.included.includes(k) ? `${l} (included in ${PACKAGE_LABEL[c.package]})` : `${l} (${formatMoney(P(`gov-${k}`), c.currency)}/mo)`) : l])}
          value={c.governance}
          onChange={(v) => set("governance", v)}
          disabled={disabled}
        />
        <Field label="Evidence retention" htmlFor="cf-ret">
          <Select id="cf-ret" value={c.retention} disabled={disabled} onChange={(e) => set("retention", e.target.value as QuoteConfig["retention"])}>
            {Object.entries(RETENTION).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
                {k !== "r90" ? ` (${formatMoney(P(`ret-${k}`), c.currency)}/mo)` : " (included)"}
              </option>
            ))}
          </Select>
        </Field>
      </Group>

      <Group title="Deployment">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Deployment" htmlFor="cf-dep">
            <Select id="cf-dep" value={c.deployment} disabled={disabled} onChange={(e) => set("deployment", e.target.value as QuoteConfig["deployment"])}>
              {Object.entries(DEPLOYMENT).map(([k, [l]]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Additional regions" htmlFor="cf-reg" hint={`${formatMoney(P("dep-region"), c.currency)}/mo each`}>
            <NumberInput id="cf-reg" value={c.extraRegions} onChange={(n) => set("extraRegions", n)} disabled={disabled} />
          </Field>
          <Field label="Data residency" htmlFor="cf-res">
            <Select id="cf-res" value={c.residency} disabled={disabled} onChange={(e) => set("residency", e.target.value)}>
              {COUNTRIES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
        </div>
        {c.deployment !== "saas" ? (
          <p className="text-xs text-ink-muted">
            {DEPLOYMENT[c.deployment][1]}. Set-up is a one-time {formatMoney(P(`set-${c.deployment}`), c.currency)}. Environment readiness is tracked on the contract but never holds up the start date or billing.
          </p>
        ) : null}
      </Group>

      <Group title="Support">
        <Field label="Support" htmlFor="cf-sup">
          <Select id="cf-sup" value={c.support} disabled={disabled} onChange={(e) => set("support", e.target.value as QuoteConfig["support"])}>
            {Object.entries(SUPPORT).map(([k, [l, d]]) => (
              <option key={k} value={k}>
                {l}: {d}
                {k !== "standard" ? ` (${formatMoney(P(`sup-${k}`), c.currency)}/mo)` : ""}
              </option>
            ))}
          </Select>
        </Field>
        {!disabled ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Toggle id="cf-tam" checked={c.tam} onChange={(v) => set("tam", v)} label="Technical account manager" description={`${formatMoney(P("sup-tam"), c.currency)}/mo`} />
            <Toggle id="cf-sla" checked={c.customSla} onChange={(v) => set("customSla", v)} label="Custom SLA" description={`${formatMoney(P("sup-sla"), c.currency)}/mo`} />
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            {c.tam ? "Technical account manager. " : ""}
            {c.customSla ? `Custom SLA: ${c.slaText}` : ""}
          </p>
        )}
        {c.customSla && !disabled ? (
          <Field label="SLA terms" htmlFor="cf-sla-text">
            <Input id="cf-sla-text" value={c.slaText} onChange={(e) => set("slaText", e.target.value)} placeholder="1 hour critical response, 99.95% availability" />
          </Field>
        ) : null}
      </Group>

      <Group title="Professional services">
        <div className="grid gap-3 sm:grid-cols-3">
          {SERVICES.map(([k, label, unit]) => (
            <Field key={k} label={label} htmlFor={`cf-svc-${k}`} hint={`${formatMoney(P(`svc-${k}`), c.currency)} ${unit}`}>
              <NumberInput id={`cf-svc-${k}`} value={c.services[k]} onChange={(n) => set("services", { ...c.services, [k]: n })} disabled={disabled} />
            </Field>
          ))}
        </div>
      </Group>
    </div>
  );
}

const ADJ_LABEL: Record<Adjustment["type"], string> = {
  percent: "Percentage off monthly",
  fixed_monthly: "Fixed amount off monthly",
  fixed_once: "Fixed amount off one-time fees",
};

/** Stage 3: commercial terms and discretionary adjustments. */
export function TermsForm({ config: c, onChange, disabled, verifiedCurrencies, renewal }: FormProps & { verifiedCurrencies: Currency[]; renewal: boolean }) {
  const set = <K extends keyof QuoteConfig>(k: K, v: QuoteConfig[K]) => onChange({ ...c, [k]: v });
  const setAdj = (i: number, patch: Partial<Adjustment>) => set("adjustments", c.adjustments.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  return (
    <div>
      <Group title="Term and billing">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Currency" htmlFor="tf-cur" hint="Only currencies with a verified account">
            <Select id="tf-cur" value={c.currency} disabled={disabled} onChange={(e) => set("currency", e.target.value as Currency)}>
              {CURRENCIES.map((x) => (
                <option key={x} value={x}>
                  {x}
                  {verifiedCurrencies.includes(x) ? "" : " (no verified account)"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Start date" htmlFor="tf-start" hint={renewal ? "Day after the current contract ends" : undefined}>
            <Input id="tf-start" type="date" value={c.startDate} disabled={disabled} onChange={(e) => e.target.value && set("startDate", e.target.value)} />
          </Field>
          <Field label="Term" htmlFor="tf-term">
            <NumberInput id="tf-term" value={c.termMonths} min={1} max={60} suffix="months" onChange={(n) => set("termMonths", n)} disabled={disabled} />
          </Field>
          <Field label="Billing" htmlFor="tf-bill">
            <Select id="tf-bill" value={c.billing} disabled={disabled} onChange={(e) => set("billing", e.target.value as QuoteConfig["billing"])}>
              <option value="annual">Annually in advance (prepayment discount)</option>
              <option value="quarterly">Quarterly in advance</option>
              <option value="monthly">Monthly in advance</option>
            </Select>
          </Field>
          <Field label="Payment terms" htmlFor="tf-pay" hint="Over 45 days needs approval">
            <NumberInput id="tf-pay" value={c.paymentTermsDays} max={120} suffix="days" onChange={(n) => set("paymentTermsDays", n)} disabled={disabled} />
          </Field>
          <Field label="One-time fees" htmlFor="tf-once">
            <Select id="tf-once" value={c.oneTimeBilling} disabled={disabled} onChange={(e) => set("oneTimeBilling", e.target.value as QuoteConfig["oneTimeBilling"])}>
              <option value="upfront">On the first invoice</option>
              <option value="split">Half on the first invoice, half two months later</option>
            </Select>
          </Field>
          <Field label="Renewal" htmlFor="tf-renew">
            <Select id="tf-renew" value={c.renewal} disabled={disabled} onChange={(e) => set("renewal", e.target.value as QuoteConfig["renewal"])}>
              <option value="auto">Renews automatically for 12 months</option>
              <option value="manual">Ends unless a renewal is signed</option>
            </Select>
          </Field>
          <Field label="Notice period" htmlFor="tf-notice">
            <NumberInput id="tf-notice" value={c.noticeDays} max={365} suffix="days" onChange={(n) => set("noticeDays", n)} disabled={disabled} />
          </Field>
          <Field label="Quotation valid for" htmlFor="tf-valid">
            <NumberInput id="tf-valid" value={c.validityDays} min={1} max={90} suffix="days" onChange={(n) => set("validityDays", n)} disabled={disabled} />
          </Field>
        </div>
        <Field label="Special terms" htmlFor="tf-special" hint="Anything here needs commercial approval">
          <Textarea id="tf-special" rows={2} value={c.specialTerms} disabled={disabled} onChange={(e) => set("specialTerms", e.target.value)} />
        </Field>
      </Group>

      <Group title="Adjustments">
        {c.adjustments.length === 0 ? <p className="text-sm text-ink-muted">No discretionary discounts.</p> : null}
        {c.adjustments.map((a, i) => (
          <div key={a.id} className="grid items-end gap-2 sm:grid-cols-[180px_140px_1fr_auto]">
            <Field label="Type" htmlFor={`adj-t-${a.id}`}>
              <Select id={`adj-t-${a.id}`} value={a.type} disabled={disabled} onChange={(e) => setAdj(i, { type: e.target.value as Adjustment["type"], value: 0 })}>
                {Object.entries(ADJ_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Value" htmlFor={`adj-v-${a.id}`}>
              {a.type === "percent" ? (
                <PercentInput id={`adj-v-${a.id}`} value={a.value} onChange={(n) => setAdj(i, { value: n })} disabled={disabled} />
              ) : (
                <MoneyInput id={`adj-v-${a.id}`} value={a.value} currency={c.currency} onChange={(n) => setAdj(i, { value: n })} disabled={disabled} />
              )}
            </Field>
            <Field label="Reason" htmlFor={`adj-r-${a.id}`}>
              <Input id={`adj-r-${a.id}`} value={a.reason} disabled={disabled} onChange={(e) => setAdj(i, { reason: e.target.value })} placeholder="Shown to approvers" />
            </Field>
            {!disabled ? (
              <Button variant="ghost" aria-label="Remove adjustment" onClick={() => set("adjustments", c.adjustments.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        ))}
        {!disabled ? (
          <Button size="sm" onClick={() => set("adjustments", [...c.adjustments, { id: `adj-${Date.now()}`, type: "percent", value: 500, reason: "" }])}>
            <Plus className="h-4 w-4" /> Add adjustment
          </Button>
        ) : null}
      </Group>
    </div>
  );
}
