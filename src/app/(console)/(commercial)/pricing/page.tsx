"use client";

import { Fragment, useState } from "react";

import { LoadFailed, MoneyInput, NumberInput, PercentInput } from "@/components/commercial/parts";
import { DraftBar, useDraftState, VersionHistory } from "@/components/commercial/SettingsDraft";
import { FilterTabs, PageBody, Section } from "@/components/console/kit";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, Field, Input, Select } from "@/components/ui/primitives";
import { TableSkeleton } from "@/components/ui/states";
import { useCatalogue, useCommercialAccess } from "@/hooks/useCommercial";
import * as api from "@/lib/api/commercial";
import { LEVEL_LABEL } from "@/lib/commercial/access";
import { ASSESSMENT_FIELD_LABEL, governanceName, PACKAGE_LABEL, RETENTION, SERVICES, SUPPORT } from "@/lib/commercial/catalogue";
import { catalogueErrors } from "@/lib/commercial/settings";
import { APPROVAL_LEVELS, type ApprovalLevel, type CatalogueData, type PackageKey } from "@/lib/commercial/types";
import { formatCount } from "@/lib/commercial/util";

type Tab = "catalogue" | "rules" | "policy" | "versions";

const outcome = (then: string, to: string) => {
  if (then === "package") return `At least the ${PACKAGE_LABEL[to as PackageKey] ?? to} package`;
  if (then === "governance") return `Add ${governanceName(to)}`;
  if (then === "retention") return `Keep evidence ${RETENTION[to as keyof typeof RETENTION] ?? to}`;
  if (then === "support") return SUPPORT[to as keyof typeof SUPPORT]?.[0] ?? to;
  return `Add ${SERVICES.find((s) => s[0] === to)?.[1] ?? to}`;
};

export default function PricingPage() {
  const settings = useCatalogue();
  const { can } = useCommercialAccess();
  const [tab, setTab] = useState<Tab>("catalogue");
  const s = useDraftState(settings.data);
  const w = s.work;
  const editable = can("pricing.manage") && s.draft?.status !== "pending";
  const set = (patch: Partial<CatalogueData>) => w && s.setWork({ ...w, ...patch });

  return (
    <>
      <PageHeader
        title="Pricing"
        description="The catalogue, the rules that turn an assessment into a configuration, and the policy that decides who approves. Prices are held in USD and converted at the published rate."
      />
      <PageBody>
        {settings.isError ? (
          <Card>
            <LoadFailed
              error={settings.error}
              onRetry={() => settings.refetch()}
              title="No pricing yet"
              body="Nothing has been published. The catalogue, pricing rules and approval policy will appear here once the first version is."
            />
          </Card>
        ) : !settings.data || !w ? (
          <Card>
            <TableSkeleton rows={8} />
          </Card>
        ) : (
          <>
            <DraftBar
              what="prices"
              cap="pricing.manage"
              live={s.live}
              draft={s.draft}
              work={w}
              dirty={s.dirty}
              reset={s.reset}
              withDate
              errors={catalogueErrors(w)}
              api={{
                save: api.saveCatalogueDraft,
                request: (note, date) => api.requestCataloguePublish(date, note),
                withdraw: api.withdrawCatalogueRequest,
                publish: api.publishCatalogue,
                discard: api.discardCatalogueDraft,
              }}
            />
            <FilterTabs
              value={tab}
              onChange={setTab}
              options={[
                { value: "catalogue", label: "Catalogue" },
                { value: "rules", label: "Pricing rules" },
                { value: "policy", label: "Approval policy" },
                { value: "versions", label: "Versions", count: settings.data.versions.length },
              ]}
            />

            {tab === "catalogue" ? (
              <>
                <Section title="Settings">
                  <div className="grid gap-3 px-4 py-4 sm:grid-cols-3">
                    <Field label="Package floor, monthly" htmlFor="pr-floor" hint="No package can be priced below it">
                      <MoneyInput id="pr-floor" value={w.floor} currency="USD" disabled={!editable} onChange={(n) => set({ floor: n })} />
                    </Field>
                    <Field label="Executions per incident" htmlFor="pr-epi" hint="Planning ratio for recommendations">
                      <NumberInput id="pr-epi" value={w.executionsPerIncident} min={1} disabled={!editable} onChange={(n) => set({ executionsPerIncident: n })} />
                    </Field>
                    <Field label="Annual prepayment discount" htmlFor="pr-annual">
                      <PercentInput id="pr-annual" value={w.annualDiscountBps} disabled={!editable} onChange={(n) => set({ annualDiscountBps: n })} />
                    </Field>
                  </div>
                </Section>
                <Section title="Price list" description="List prices in USD. Cost is the share of the price it takes to deliver, used for margin.">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-line text-xs text-ink-faint">
                          <th className="px-4 py-2 font-normal">Item</th>
                          <th className="px-4 py-2 font-normal">Unit</th>
                          <th className="w-40 px-4 py-2 font-normal">Price</th>
                          <th className="w-28 px-4 py-2 font-normal">Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {w.items.map((it, i) => (
                          <Fragment key={it.sku}>
                            {i === 0 || w.items[i - 1]?.category !== it.category ? (
                              <tr className="bg-raised/60">
                                <td colSpan={4} className="px-4 py-1.5 text-2xs font-semibold uppercase tracking-wide text-ink-faint">
                                  {it.category}
                                </td>
                              </tr>
                            ) : null}
                            <tr className="align-top">
                              <td className="px-4 py-2">
                                <p className="text-ink">{it.name}</p>
                                {it.allowance ? (
                                  <p className="text-xs text-ink-faint">
                                    {formatCount(it.allowance.incidents)} incidents · {formatCount(it.allowance.executions)} executions · {it.allowance.concurrency} concurrent
                                    {it.allowance.included.length ? ` · includes ${it.allowance.included.map(governanceName).join(", ")}` : ""}
                                  </p>
                                ) : null}
                              </td>
                              <td className="px-4 py-2 text-ink-muted">{it.unit}</td>
                              <td className="px-4 py-2">
                                <MoneyInput value={it.price} currency="USD" disabled={!editable} onChange={(n) => set({ items: w.items.map((x) => (x.sku === it.sku ? { ...x, price: n } : x)) })} />
                              </td>
                              <td className="px-4 py-2">
                                <PercentInput value={it.costBps} disabled={!editable} onChange={(n) => set({ items: w.items.map((x) => (x.sku === it.sku ? { ...x, costBps: n } : x)) })} />
                              </td>
                            </tr>
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Section>
              </>
            ) : null}

            {tab === "rules" ? (
              <Section title="Pricing rules" description="Read the assessment and recommend scope. A package rule sets the smallest package allowed; the cheapest package that covers the need is then chosen.">
                <ul className="divide-y divide-line">
                  {w.rules.map((r) => (
                    <li key={r.id} className="grid items-center gap-3 px-4 py-2.5 text-sm sm:grid-cols-[auto_1fr_180px_1fr]">
                      <input
                        type="checkbox"
                        aria-label={`Enable ${r.name}`}
                        className="h-4 w-4 accent-signal-strong"
                        checked={r.enabled}
                        disabled={!editable}
                        onChange={(e) => set({ rules: w.rules.map((x) => (x.id === r.id ? { ...x, enabled: e.target.checked } : x)) })}
                      />
                      <div>
                        <p className={r.enabled ? "text-ink" : "text-ink-faint"}>{r.name}</p>
                        <p className="text-xs text-ink-faint">
                          {r.id} · {ASSESSMENT_FIELD_LABEL[r.field]} {r.op === "has" ? "includes" : r.op === "is" ? "is" : r.op}
                        </p>
                      </div>
                      {typeof r.value === "number" ? (
                        <NumberInput value={r.value} disabled={!editable} onChange={(n) => set({ rules: w.rules.map((x) => (x.id === r.id ? { ...x, value: n } : x)) })} />
                      ) : (
                        <Input value={r.value} disabled={!editable} onChange={(e) => set({ rules: w.rules.map((x) => (x.id === r.id ? { ...x, value: e.target.value } : x)) })} />
                      )}
                      <p className="text-ink-muted">{outcome(r.then, r.to)}</p>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}

            {tab === "policy" ? (
              <Section title="Approval policy" description="Every rule that a quotation trips adds its level. Levels go commercial, then financial, then executive, each decided by a different person who didn't prepare the quotation.">
                <ul className="divide-y divide-line">
                  {w.policy.map((p) => (
                    <li key={p.id} className="grid items-center gap-3 px-4 py-2.5 text-sm sm:grid-cols-[auto_1fr_160px_160px]">
                      <input
                        type="checkbox"
                        aria-label={`Enable ${p.label}`}
                        className="h-4 w-4 accent-signal-strong"
                        checked={p.enabled}
                        disabled={!editable}
                        onChange={(e) => set({ policy: w.policy.map((x) => (x.id === p.id ? { ...x, enabled: e.target.checked } : x)) })}
                      />
                      <p className={p.enabled ? "text-ink" : "text-ink-faint"}>{p.label}</p>
                      {p.threshold === null ? (
                        <span className="text-xs text-ink-faint">Always</span>
                      ) : p.metric === "tcv" ? (
                        <MoneyInput value={p.threshold} currency="USD" disabled={!editable} onChange={(n) => set({ policy: w.policy.map((x) => (x.id === p.id ? { ...x, threshold: n } : x)) })} />
                      ) : (
                        <PercentInput value={p.threshold} disabled={!editable} onChange={(n) => set({ policy: w.policy.map((x) => (x.id === p.id ? { ...x, threshold: n } : x)) })} />
                      )}
                      <Select value={p.level} disabled={!editable} onChange={(e) => set({ policy: w.policy.map((x) => (x.id === p.id ? { ...x, level: e.target.value as ApprovalLevel } : x)) })}>
                        {APPROVAL_LEVELS.map((l) => (
                          <option key={l} value={l}>
                            {LEVEL_LABEL[l]}
                          </option>
                        ))}
                      </Select>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}

            {tab === "versions" ? (
              <Section title="Published versions" description="A quotation stays on the version it was priced on until someone moves it.">
                <VersionHistory settings={settings.data} />
              </Section>
            ) : null}
          </>
        )}
      </PageBody>
    </>
  );
}
