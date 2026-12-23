# Commercial console: plan

**Status, 23 December 2026.** The console screens and the pricing rules are
built in this repository. None of it works yet, because the server API it needs
doesn't exist. This document covers what was decided, what is done, the order
of the remaining work, and the settings to load on day one. The endpoint-level
contract is in [commercial-api.md](commercial-api.md).

## Goal

Run enterprise contracts from first quotation to cash inside the admin console:
- price a deal consistently against a published catalogue;
- get the right people to approve it;
- record the customer's signature;
- invoice and collect against the contract;
- renew it without a gap in service.

The process has to hold up to an audit. No one person can approve their own
deal, change bank details, or publish their own pricing change.

## What changed from the prototype

The HTML prototype got the screens broadly right, but several rules were wrong.
The build fixes them:

| Prototype | Now |
|---|---|
| UK and EU customers contracted with Scrubbe UK Limited, which has no bank account. There was no EUR account. | Every customer contracts with Scrubbe Inc. A quotation can only be in a currency with a bank account that two finance people have confirmed. |
| Service went live only after payment, which contradicts 30- and 60-day payment terms. There was no consequence for not paying. | A contract goes live on its start date, once both sides have signed. Payment never holds it up. An invoice 30 days overdue lets finance suspend service, with a reason, and paying lifts the suspension. |
| Renewal switched the service off on renewal day. | A renewal starts the day after the old end date. A contract with no notice renews automatically. |
| Implementation sign-off gated itself. | Delivery milestones are tracked but gate nothing. |
| Overage was promised but never billed, and each month's usage overwrote the last. | Each month's usage is closed and kept. Overage goes on a separate invoice at the rates frozen in the contract. |
| A Super Admin could change bank details alone. | Every bank change needs a second finance person, whatever the proposer's role. |
| VAT was charged at the destination rate when there was no tax ID. US sales tax was a flat rate. | Tax is charged only where Scrubbe holds a registration. Otherwise a reverse charge applies, and it needs the customer's valid tax ID, so the quotation is blocked rather than taxed wrongly. US tax is set by state. |
| The pricing engine, the audit trail and the secrets all lived in the browser. | The server prices, checks and records everything. The browser only previews. |

## Decisions

These were agreed when scoping the build:

- **Scope:**
  - In: catalogue and pricing rules; tax, currency and the legal entity;
    customers and assessments; the five-stage quotation; approvals; agreements;
    subscriptions; invoices; payments; entitlements; renewals; the audit trail.
  - Deferred: analytics, PDF export, Stripe, and the catalogue "what if"
    simulation.
- **Data:** the console calls the Scrubbe API. There is no sample data in the
  console.
- **Roles:** the existing staff roles, with commercial work split by tier.
  - Administrators quote, approve at the commercial level, countersign and
    manage pricing.
  - Finance approves at the financial level and runs tax, rates, bank
    accounts and suspension.
  - Executive approval is for Owners only.
  - The matrix is in [commercial-api.md](commercial-api.md#capabilities).
- **Customer portal:** none for now. Staff record the customer's signature, with
  the reference of the signed copy as evidence.
- **Rules engine:** written once, in `src/lib/commercial/`, for the server to
  reuse.
- **Contracting entity:** Scrubbe Inc. for every customer.
- **Going live:** needs the customer's signature, Scrubbe's countersignature and
  the start date. Service is suspended if an invoice is overdue.
- **Overage:** a separate invoice each month, in arrears.

These were decided during the build. Confirm or change them in phase 0:

1. The commercial console sits on top of the existing Billing module. Contract
   invoices also appear in Billing, and payments are recorded there.
2. A commercial account can be a prospect with no workspace. It needs a linked
   workspace before Scrubbe countersigns.
3. Scrubbe always countersigns. The countersigner can't be the quotation's
   author or the person who recorded the customer's signature.
4. Usage months close automatically on the 1st. There is no manual close.
5. Auto-renewal keeps the same prices and terms for 12 months, with no
   uplift. One-time fees don't repeat.
6. Changing a running contract mid-term, such as an upgrade or added
   capacity, is out of scope for now. Do it by renewing early.

## What is done

Everything below is in this repository and passes typecheck, lint and a
production build. It isn't committed yet.

- **Screens:**
  - Quotations: the list, and a quotation with its five stages.
  - Approvals.
  - Contracts: the list and the detail page.
  - Accounts: the list and the detail page.
  - Pricing settings.
  - Finance settings.
  - All of them are in the sidebar.
- **Rules:**
  - Package recommendation, pricing and the invoice schedule.
  - Tax decisions.
  - Bank-detail validation.
  - Pre-submission checks.
  - Approval routing.
  - Collections, renewal dates, overage and entitlement checks.
  - Settings validation.
- **The API contract:** [commercial-api.md](commercial-api.md).

Until the server serves these routes, each screen shows an empty state, and
anything you try to save says it can't be saved yet. The console recognises a
missing route by the server's "Route … not found" message, or by a 404 with no
message, and treats a missing record as a normal error.

## Plan

Each phase ends with a check that says when it's finished. Phases 1 to 3 are
server work and can overlap; phase 4 needs phase 3.

### Phase 0: settle the open questions (finance and sales leads)

- Confirm or change decisions 1 to 6 above.
- Answer the [open questions](#open-questions), particularly the tax
  registrations and the bank accounts.
- Review the [initial settings](#initial-settings-version-1), especially
  the cost percentages, which drive margin approvals.

**Done when** every open question has an answer and the version 1 settings are
signed off.

### Phase 1: server foundations

- Add the database tables for:
  - accounts;
  - quotations and their versions;
  - contracts and contract invoices;
  - monthly usage;
  - overrides;
  - versioned settings (catalogue and finance);
  - bank accounts and bank changes.
  - Record history on each of them.
- Add the six commercial capabilities to the staff guard and to
  `/admin/auth/me`.
- Build the read endpoints, settings drafts and publishing, and bank changes.
  The two-person checks are enforced on the server.
- Run the rules from `src/lib/commercial/` on the server. Either share the
  folder as a package or port it with tests that match its output.

**Done when** Pricing and Finance work against staging, and a second person is
needed to publish settings or confirm a bank change.

### Phase 2: quotations and approvals

- Build the account, assessment and workspace-link endpoints.
- Build the full quotation flow: create, save and re-price, submit, approval
  decisions, withdraw, issue, decline, revise, record acceptance.
- Build the approvals inbox.
- Write every approval and acceptance to the staff audit log.

**Done when** a quotation can go from draft to accepted in staging, its approvers
are separate people at each level, and a blocked check stops submission and
issue.

### Phase 3: contracts, Billing and scheduled work

- Create the contract on acceptance. Add countersignature, milestones,
  suspension and reinstatement, notice of non-renewal, renewal quotations,
  overrides, and payment instructions.
- Connect to Billing.
  - Raising a contract invoice creates and issues the Billing invoice.
  - Payments recorded in Billing update the contract invoice.
- Run the daily job for:
  - raising invoices;
  - closing usage months and billing overage;
  - lifting suspensions;
  - auto-renewing;
  - reminders.
  - Run it again straight after a countersignature or a payment.

**Done when** a contract in staging raises its first invoice on schedule, closes
a usage month and invoices any overage, and is suspended for an overdue
invoice. Recording the payment in Billing must lift the suspension.

### Phase 4: enforcement in the product

- The workspace app enforces the contract with the same entitlement check:
  - agents, integrations and governance features;
  - incident, execution and concurrency allowances;
  - live overrides.
- Suspension for non-payment blocks the workspace and tells its admins why,
  in the same way a moderation suspension does now.
- Usage metering feeds monthly usage from real incidents and executions.

**Done when** a suspended contract blocks its workspace, and paying restores
it.

### Phase 5: go live

- Load the version 1 settings below, with real values in place of every gap.
- Have finance enter and confirm the real bank accounts.
- Train sales and finance staff. Run the first real deal as a pilot, with
  finance checking every step.
- Decide what happens to old per-workspace quotations and agreements in
  Billing: leave them where they are, or import them.

**Done when** the first customer is invoiced from a contract and pays into a
confirmed account.

### Later

- Mid-term amendments.
- Quotation and invoice PDFs.
- A customer portal for e-signature.
- Stripe.
- Revenue analytics.
- Catalogue simulation.

## Initial settings (version 1)

These come from the prototype. Load them as the first published versions once
phase 0 has signed them off. Prices are in USD; the "cost" column is the cost
to Scrubbe as a share of the price, which drives the margin approvals.

### Catalogue

| SKU | Item | Unit | Price | Cost |
|---|---|---|--:|--:|
| `pkg-launch` | Launch package | month | $350 | 22% |
| `pkg-growth` | Growth package | month | $1,900 | 21% |
| `pkg-scale` | Scale package | month | $4,800 | 20% |
| `pkg-enterprise` | Enterprise package | month | $11,500 | 19% |
| `inc-extra` | Additional incident allowance | incident / month | $3.00 | 25% |
| `inc-over` | Incident overage | incident | $4.50 | 25% |
| `exe-extra` | Additional agent executions | 1,000 / month | $140 | 42% |
| `exe-over` | Agent execution overage | execution | $0.18 | 42% |
| `con-extra` | Additional concurrent execution | slot / month | $60 | 35% |
| `model-regional` | Dedicated regional model endpoint | month | $950 | 60% |
| `ret-r365` | Evidence retention, 1 year | month | $180 | 30% |
| `ret-r2555` | Evidence retention, 7 years | month | $620 | 35% |
| `gov-compliance` | Compliance reporting | month | $600 | 15% |
| `gov-sso` | SSO | month | $250 | 10% |
| `gov-scim` | SCIM provisioning | month | $200 | 10% |
| `gov-iam` | Advanced IAM | month | $450 | 12% |
| `dep-dedicated` | Dedicated tenant environment | month | $2,400 | 55% |
| `dep-private` | Private cloud | month | $4,200 | 60% |
| `dep-vpc` | Customer-controlled VPC | month | $3,600 | 40% |
| `dep-region` | Additional region | region / month | $850 | 60% |
| `set-dedicated` | Dedicated environment set-up | one-time | $7,500 | 55% |
| `set-private` | Private cloud set-up | one-time | $18,000 | 60% |
| `set-vpc` | Customer VPC set-up | one-time | $22,000 | 60% |
| `sup-premium` | Premium support | month | $900 | 50% |
| `sup-always` | 24/7 support | month | $2,600 | 60% |
| `sup-tam` | Dedicated technical account management | month | $3,800 | 65% |
| `sup-sla` | Custom SLA arrangements | month | $1,200 | 35% |
| `svc-impl` | Implementation | fixed | $4,500 | 60% |
| `svc-onboard` | Onboarding | fixed | $1,800 | 60% |
| `svc-migrate` | Migration | fixed | $6,000 | 65% |
| `svc-customint` | Custom integration development | connector | $6,500 | 65% |
| `svc-train` | Training | day | $1,200 | 55% |
| `svc-arch` | Architecture assessment | fixed | $5,200 | 60% |
| `svc-custeng` | Custom engineering | day | $1,150 | 65% |

What each package includes every month:

| Package | Incidents | Agent executions | Concurrent executions | Includes |
|---|--:|--:|--:|---|
| Launch | 50 | 500 | 2 | none |
| Growth | 250 | 3,000 | 5 | SSO |
| Scale | 1,000 | 12,000 | 15 | SSO, SCIM |
| Enterprise | 4,000 | 50,000 | 40 | SSO, SCIM, compliance reporting |

Package floor: $350 a month. The engine estimates 12 agent executions per
incident. Paying annually in advance earns a 12% discount.

### Pricing rules

A package rule sets the smallest package allowed. The engine then picks the
cheapest package that covers the assessed need.

| Rule | When the assessment shows | Then |
|---|---|---|
| Very large operations | more than 2,500 incidents a month | at least Enterprise |
| Large incident load | more than 700 incidents a month | at least Scale |
| Mid-size engineering team | more than 25 engineers | at least Growth |
| SSO requirement | SSO needed | add SSO |
| SCIM requirement | SCIM needed | add SCIM provisioning |
| Advanced IAM requirement | Advanced IAM needed | add Advanced IAM |
| Regulated payments | PCI DSS | add compliance reporting |
| Operational resilience | DORA | keep evidence for 7 years |
| Out-of-hours service level | 24/7 support expected | 24/7 support |
| Extended support expectation | extended-hours support expected | premium support |
| Many production services | more than 60 production services | add an architecture assessment |

### Approval policy

| Trigger | Approval |
|---|---|
| Discretionary discount above 10% | Commercial |
| Discretionary discount above 20% | Financial |
| Discretionary discount above 30% | Executive |
| Total contract value above $250,000 | Financial |
| Total contract value above $1,000,000 | Executive |
| Gross margin below 65% | Financial |
| Gross margin below 50% | Executive |
| Private cloud or customer VPC deployment | Commercial |
| Custom integration or engineering work | Commercial |
| Non-standard contractual terms | Commercial |

### Tax rules

Scrubbe Inc. holds no VAT or GST registration in this starting set. Business
customers abroad therefore account for tax under the reverse charge, and their
tax ID is required. A tax adviser must confirm every row before launch.

| Country | Tax | Rate | Treatment |
|---|---|--:|---|
| United States | Sales tax | — | Not charged. Add a state rule for each state where Scrubbe Inc. is registered to collect. |
| United Kingdom | VAT | 20% | Reverse charge |
| Ireland | VAT | 23% | Reverse charge |
| Germany | VAT | 19% | Reverse charge |
| France | VAT | 20% | Reverse charge |
| Netherlands | VAT | 21% | Reverse charge |
| Norway | VAT | 25% | Reverse charge |
| Australia | GST | 10% | Reverse charge |
| Canada | GST/HST | 5% | Not charged (not registered) |

The country list on accounts also includes Nigeria, which has no rule here.
Until finance adds one, a quotation for a Nigerian customer is blocked.

### Finance settings

| Setting | Value |
|---|---|
| Legal name | Scrubbe Inc. |
| Jurisdiction | Delaware, United States. **Confirm.** |
| Registered address | **Needed.** It is printed on invoices and payment instructions. |
| Tax registrations | **Needed.** For example the EIN, and any VAT number obtained later. |
| Invoice prefix | `SCR`, giving payment references like `SCR-TN0007-INV000123` |
| Billing contact email | **Needed.** |
| Standard payment terms | 30 days |
| GBP and EUR rates | **Enter on day one**, with their source |
| Buffer on converted prices | 0% |
| Oldest rate a quotation may use | 45 days |
| Payment reminders | 1, 7 and 14 days after the due date |
| Suspension allowed after | 30 days overdue |
| Bank accounts | **Needed** for USD, GBP and EUR. Each one is entered and confirmed by two finance people. |

## Open questions

1. **Tax.** Where is Scrubbe Inc. registered, or where will it register, to
   charge sales tax, VAT or GST? Does the reverse-charge treatment hold for
   each country above?
2. **Bank accounts.** Which accounts take USD, GBP and EUR, and who are the two
   finance people who confirm them?
3. **Exchange rates.** Where do rates come from, and how often are they
   updated? Quotations are blocked once a rate is older than 45 days.
4. **Authority.** Should executive approval stay with Owners only? Should
   countersigning stay with Administrators and Owners?
5. **Prices and costs.** Are the prototype's prices and cost percentages
   right? The cost percentages decide which deals need financial or executive
   approval.
6. **Contract paper.** Which template and e-signature tool produce the signed
   copy whose reference staff record?
7. **Collections.** Who sends reminders and suspension notices, and from which
   address? Should a suspension also need a second person?
8. **Renewals.** Should auto-renewal apply a price uplift?
9. **Existing deals.** Do the per-workspace quotations and agreements already
   in Billing stay there, or move into the commercial console?

## Risks

- **The console and the server disagree on price.** The console previews with
  `src/lib/commercial/`, and the server must give the same answer. Share the
  code or test the port against it. The server's price is always the one saved.
- **There are no automated tests for the rules yet.** This repository has no
  test runner. Add unit tests for pricing, tax, approvals, collections and
  renewal dates on the server side.
- **Suspension reaches customers.** It needs phase 4 enforcement and clear
  customer messaging before finance uses it.
- **Wrong tax settings make wrong invoices.** The engine blocks a quotation it
  can't tax correctly, but it only knows the rules finance gives it.

## Testing

There is no sample data in the console, so the screens can be exercised only
against a server. Give the staging server its own seeded test data: invented
customers and published test bank numbers, never real ones. Then walk every
rule in [commercial-api.md](commercial-api.md) on staging, including each
two-person rule with two real staff logins, before phase 5.
