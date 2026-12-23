"use client";

import { useEffect, useState } from "react";

import { CheckboxList, NumberInput } from "@/components/commercial/parts";
import { Button, Field, Select, Textarea } from "@/components/ui/primitives";
import { useCommercialMutation } from "@/hooks/useCommercial";
import { saveAssessment } from "@/lib/api/commercial";
import { AGENTS, COMPLIANCE_OPTIONS, COUNTRIES, DEPLOYMENT, IDENTITY_OPTIONS, INTEGRATIONS, PROVIDER_OPTIONS } from "@/lib/commercial/catalogue";
import type { Assessment, CommercialAccount, DeploymentKey, SupportExpectation } from "@/lib/commercial/types";

const COUNTS: Array<[keyof Assessment, string]> = [
  ["engineers", "Engineers"],
  ["teams", "Engineering teams"],
  ["apps", "Applications"],
  ["services", "Production services"],
  ["environments", "Environments"],
  ["incidents", "Incidents a month"],
  ["majorIncidents", "Major incidents a month"],
  ["growthPct", "Expected growth, %"],
  ["concurrency", "Concurrent agent runs"],
];

const pairs = (list: string[]) => list.map((x) => [x, x] as [string, string]);

/** What the customer told us. Pricing rules read it; it never sets a price by itself. */
export function AssessmentForm({ account, editable, onSaved }: { account: CommercialAccount; editable: boolean; onSaved?: () => void }) {
  const [a, setA] = useState<Assessment>(account.assessment);
  useEffect(() => setA(account.assessment), [account.assessment]);
  const dirty = JSON.stringify(a) !== JSON.stringify(account.assessment);
  const save = useCommercialMutation((next: Assessment) => saveAssessment(account.id, next), { success: "Assessment saved.", onSuccess: () => onSaved?.() });
  const set = <K extends keyof Assessment>(k: K, v: Assessment[K]) => setA((x) => ({ ...x, [k]: v }));

  return (
    <div className="space-y-5 px-4 py-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {COUNTS.map(([k, label]) => (
          <Field key={k} label={label} htmlFor={`as-${k}`}>
            <NumberInput id={`as-${k}`} value={a[k] as number} onChange={(n) => set(k, n as never)} disabled={!editable} />
          </Field>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Deployment preference" htmlFor="as-deploy">
          <Select id="as-deploy" value={a.deployment} disabled={!editable} onChange={(e) => set("deployment", e.target.value as DeploymentKey)}>
            {Object.entries(DEPLOYMENT).map(([k, [label]]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Data residency" htmlFor="as-res">
          <Select id="as-res" value={a.residency} disabled={!editable} onChange={(e) => set("residency", e.target.value)}>
            {COUNTRIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Support expectation" htmlFor="as-sup">
          <Select id="as-sup" value={a.support} disabled={!editable} onChange={(e) => set("support", e.target.value as SupportExpectation)}>
            {["Business hours", "Extended hours", "24/7"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Cloud providers">
        <CheckboxList options={pairs(PROVIDER_OPTIONS)} value={a.providers} onChange={(v) => set("providers", v)} disabled={!editable} columns={3} />
      </Field>
      <Field label="Identity requirements">
        <CheckboxList options={pairs(IDENTITY_OPTIONS)} value={a.identity} onChange={(v) => set("identity", v)} disabled={!editable} columns={3} />
      </Field>
      <Field label="Compliance requirements">
        <CheckboxList options={pairs(COMPLIANCE_OPTIONS)} value={a.compliance} onChange={(v) => set("compliance", v)} disabled={!editable} columns={3} />
      </Field>
      <Field label="Agents wanted">
        <CheckboxList options={AGENTS.map(([k, label]) => [k, label])} value={a.agents} onChange={(v) => set("agents", v)} disabled={!editable} />
      </Field>
      <Field label="Systems to integrate">
        <CheckboxList options={pairs(INTEGRATIONS)} value={a.integrations} onChange={(v) => set("integrations", v)} disabled={!editable} columns={3} />
      </Field>
      <Field label="Notes" htmlFor="as-notes">
        <Textarea id="as-notes" rows={3} value={a.notes} disabled={!editable} onChange={(e) => set("notes", e.target.value)} placeholder="Security constraints, procurement process, anything pricing can't see" />
      </Field>
      {editable ? (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={!dirty} onClick={() => setA(account.assessment)}>
            Undo changes
          </Button>
          <Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(a)}>
            Save assessment
          </Button>
        </div>
      ) : null}
    </div>
  );
}
