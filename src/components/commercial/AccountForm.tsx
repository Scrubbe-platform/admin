"use client";

import { Field, Input, Select, Toggle } from "@/components/ui/primitives";
import { COUNTRIES } from "@/lib/commercial/catalogue";
import { TAX_ID_HINT, taxIdValid } from "@/lib/commercial/tax";
import type { AccountInput, CommercialAccount } from "@/lib/commercial/types";

export const blankAccount = (): AccountInput => ({
  name: "", legalName: "", country: "United States", region: "", address: "", taxId: "", industry: "", website: "",
  contact: { name: "", title: "", email: "" }, billingEmail: "", poRequired: false, poNumber: "",
});

export function toInput(a: CommercialAccount): AccountInput {
  const { id: _i, code: _c, workspace: _w, assessment: _a, createdAt: _ca, createdBy: _cb, updatedAt: _u, ...rest } = a;
  void [_i, _c, _w, _a, _ca, _cb, _u];
  return rest;
}

export function accountInputValid(f: AccountInput): boolean {
  return !!f.name.trim() && !!f.legalName.trim() && !!f.country && (!f.billingEmail || /^\S+@\S+\.\S+$/.test(f.billingEmail));
}

/** The facts tax and invoicing depend on. Tax treatment is decided from country, state and tax ID. */
export function AccountForm({ value: f, onChange, disabled }: { value: AccountInput; onChange: (v: AccountInput) => void; disabled?: boolean }) {
  const set = <K extends keyof AccountInput>(k: K, v: AccountInput[K]) => onChange({ ...f, [k]: v });
  const taxHint = TAX_ID_HINT[f.country];
  const taxBad = !!f.taxId && !taxIdValid(f.country, f.taxId);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Company name" htmlFor="ac-name" required>
        <Input id="ac-name" value={f.name} disabled={disabled} onChange={(e) => set("name", e.target.value)} />
      </Field>
      <Field label="Legal name" htmlFor="ac-legal" required hint="As it appears on the contract">
        <Input id="ac-legal" value={f.legalName} disabled={disabled} onChange={(e) => set("legalName", e.target.value)} />
      </Field>
      <Field label="Country" htmlFor="ac-country" required>
        <Select id="ac-country" value={f.country} disabled={disabled} onChange={(e) => set("country", e.target.value)}>
          {COUNTRIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </Field>
      <Field label={f.country === "United States" ? "State" : "Region"} htmlFor="ac-region" required={f.country === "United States"} hint={f.country === "United States" ? "Sales tax depends on it" : undefined}>
        <Input id="ac-region" value={f.region} disabled={disabled} onChange={(e) => set("region", e.target.value)} />
      </Field>
      <Field label="Tax ID" htmlFor="ac-tax" hint={taxHint} error={taxBad ? `Doesn't look like a ${f.country} tax ID` : undefined}>
        <Input id="ac-tax" value={f.taxId} disabled={disabled} onChange={(e) => set("taxId", e.target.value)} />
      </Field>
      <Field label="Industry" htmlFor="ac-ind">
        <Input id="ac-ind" value={f.industry} disabled={disabled} onChange={(e) => set("industry", e.target.value)} />
      </Field>
      <Field label="Billing address" htmlFor="ac-addr" className="sm:col-span-2">
        <Input id="ac-addr" value={f.address} disabled={disabled} onChange={(e) => set("address", e.target.value)} />
      </Field>
      <Field label="Invoice email" htmlFor="ac-bill" hint="Accounts payable">
        <Input id="ac-bill" type="email" value={f.billingEmail} disabled={disabled} onChange={(e) => set("billingEmail", e.target.value)} />
      </Field>
      <Field label="Website" htmlFor="ac-web">
        <Input id="ac-web" value={f.website} disabled={disabled} onChange={(e) => set("website", e.target.value)} />
      </Field>
      <Field label="Primary contact" htmlFor="ac-cname">
        <Input id="ac-cname" value={f.contact.name} disabled={disabled} onChange={(e) => set("contact", { ...f.contact, name: e.target.value })} />
      </Field>
      <Field label="Their title" htmlFor="ac-ctitle">
        <Input id="ac-ctitle" value={f.contact.title} disabled={disabled} onChange={(e) => set("contact", { ...f.contact, title: e.target.value })} />
      </Field>
      <Field label="Contact email" htmlFor="ac-cemail">
        <Input id="ac-cemail" type="email" value={f.contact.email} disabled={disabled} onChange={(e) => set("contact", { ...f.contact, email: e.target.value })} />
      </Field>
      <div className="space-y-2">
        {disabled ? (
          <p className="pt-6 text-sm text-ink-muted">{f.poRequired ? `Purchase order required: ${f.poNumber || "not given yet"}` : "No purchase order needed"}</p>
        ) : (
          <>
            <Toggle id="ac-po" checked={f.poRequired} onChange={(v) => set("poRequired", v)} label="Needs a purchase order on invoices" />
            {f.poRequired ? <Input aria-label="PO number" value={f.poNumber} onChange={(e) => set("poNumber", e.target.value)} placeholder="PO number" /> : null}
          </>
        )}
      </div>
    </div>
  );
}
