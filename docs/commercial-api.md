# Commercial console API

The quote-to-cash screens (Quotations, Approvals, Contracts, Accounts, Pricing
and Finance) call `/api/v1/admin/commercial/*` on the Scrubbe API. **The server
doesn't serve these routes yet.** This document is the contract for building them.
The order of work is in [commercial-console-plan.md](commercial-console-plan.md).

The pricing and rule logic lives in `src/lib/commercial/` as plain TypeScript
with no React and no I/O: `engine.ts`, `tax.ts`, `bank.ts`, `lifecycle.ts`,
`settings.ts` and `util.ts`. The server should run the same code, by importing
or porting it, so a quotation is priced the same way on both sides. The console
prices edits locally for a preview, but **the server's price is the only one
saved**, and the server re-checks everything.

## Conventions

- Envelope as everywhere else: `{ success, message, data }`. A refused action
  returns `success: false` and a `message` that says what to do; the console
  shows it verbatim. Use 400 for a broken rule, 403 for the wrong person or a
  missing capability, 404 for a missing record and 409 for the wrong state.
- Money is an integer in minor units (cents or pence). Percentages are basis
  points (`1250` = 12.5%). FX rates are units of the foreign currency per USD
  × 10 000. Dates are `YYYY-MM-DD` in UTC; timestamps are ISO 8601.
- Shapes are in `src/lib/commercial/types.ts`; request bodies are in
  `src/lib/api/commercial.ts`.
- Every write is recorded in the staff audit log and in the record's own
  `history`. Give the `who` an `Actor`: `{ id, name }`.

## Capabilities

There are six new capabilities, added to `/admin/auth/me` alongside the
existing ones:

| Capability | Lets you | Owner | Admin | Finance | Support | Editor |
|---|---|:-:|:-:|:-:|:-:|:-:|
| `commercial.quote` | Accounts, quotations, acceptance, renewals, milestones, override requests | ✓ | ✓ | | | |
| `commercial.approve` | Commercial-level approval, countersignature, override decisions | ✓ | ✓ | | | |
| `finance.approve` | Financial-level approval | ✓ | | ✓ | | |
| `executive.approve` | Executive-level approval | ✓ | | | | |
| `pricing.manage` | Catalogue, pricing rules, approval policy | ✓ | ✓ | | | |
| `finance.manage` | Tax, FX, legal entity, collections, bank accounts, suspension | ✓ | | ✓ | | |

Reading any commercial screen needs `billing.read`. Until the server sends
these six capabilities, the console grants them from the role, as in the table
(`src/lib/commercial/access.ts`). Once the server sends any of them, it uses
only what the server sends.

## Two-person rules

Each rule compares user IDs. The server must enforce every one of them; the
console only hides the buttons.

| Action | Must not be done by |
|---|---|
| Approving a quotation at any level | The quotation's owner or whoever submitted it |
| Approving a second level of the same submitted version | Whoever approved another level of it |
| Countersigning a contract | The quotation's owner or whoever recorded the customer's acceptance |
| Publishing catalogue or finance settings | Whoever asked for the publish |
| Confirming a bank account change | Whoever proposed it |
| Deciding an entitlement override | Whoever requested it |

## Endpoints

All paths are relative to `/api/v1/admin/commercial`.

### Accounts

A commercial account is the customer as a contracting party. It can exist
before it has a workspace, as a prospect.

| Method and path | Needs | Body → returns |
|---|---|---|
| `GET /accounts?search=` | read | → `CommercialAccount[]` |
| `POST /accounts` | `commercial.quote` | `AccountInput` → `CommercialAccount` (server assigns `code`, `TN0001` and up) |
| `GET /accounts/:id` | read | → `AccountDetail` |
| `PUT /accounts/:id` | `commercial.quote` | `AccountInput` → `CommercialAccount` |
| `PUT /accounts/:id/assessment` | `commercial.quote` | `Assessment` → `CommercialAccount` |
| `PUT /accounts/:id/workspace` | `commercial.quote` | `{ workspace: { id, name } \| null }` → `CommercialAccount`. A workspace belongs to one account at most. Unlinking is refused while a contract is running. |

A US account needs a state, because sales tax is set by state.

### Quotations

A quotation has versions. Each version is priced against a specific catalogue
version and finance version, and keeps those versions until it is revised.

| Method and path | Needs | Body → returns |
|---|---|---|
| `GET /quotations?status=` | read | → `QuotationSummary[]` |
| `POST /quotations` | `commercial.quote` | `{ accountId }` → `QuotationDetail`. Starts from `recommend()`. The currency is GBP for UK accounts and USD for everyone else. |
| `GET /quotations/:id` | read | → `QuotationDetail` |
| `PUT /quotations/:id/config` | `commercial.quote` | `{ config, stage? }` → `QuotationDetail`. Only in `draft` or `returned`. The server re-prices on every save. |
| `POST /quotations/:id/reprice` | `commercial.quote` | → `QuotationDetail`. Moves the version to the live catalogue and finance versions. |
| `POST /quotations/:id/submit` | `commercial.quote` | `{ comment }` → `QuotationDetail` |
| `POST /quotations/:id/decision` | the level's capability | `{ decision: "approved" \| "returned" \| "rejected", note }` → `QuotationDetail`. A note is required unless approving. |
| `POST /quotations/:id/withdraw` | `commercial.quote` | → `QuotationDetail`. From `in_approval` or `approved` back to `draft`. Earlier approvals stop counting. |
| `POST /quotations/:id/issue` | `commercial.quote` | → `QuotationDetail`. Only when `approved`. Sets `expiresAt` to issue date + `validityDays`. |
| `POST /quotations/:id/acceptance` | `commercial.quote` | `AcceptanceInput` → `QuotationDetail & { contractId }`. Creates the contract. |
| `POST /quotations/:id/decline` | `commercial.quote` | `{ reason }` → `QuotationDetail` |
| `POST /quotations/:id/revise` | `commercial.quote` | `{ reason }` → `QuotationDetail`. Creates a new version. A revision of an expired or rejected version moves to the live settings. |

**Submit** must refuse when any of these fail:
- The account assessment is incomplete (`assessmentGaps`).
- The pricing has errors.
- Any `checks()` result is `block`.

When it succeeds, it freezes a snapshot of the account and works out the
approvals needed with `approvalsFor()`. If no approval is needed, the version is
approved by policy straight away. Otherwise levels are decided in order:
commercial, then financial, then executive. The next level waiting is
`pendingLevel()`.

**Issue** runs the checks again, because a rate can go stale between approval
and issue.

**Acceptance** is recorded by staff, because there is no customer portal. The
body names who signed, their title and email, their basis of authority, the
date they signed and the reference of the signed copy. It is refused when:
- the quotation has expired;
- the signature date is in the future, or before the issue date;
- the start date has already passed for a new contract. The customer must be
  sent a revised quotation with a new start date.

### Contracts

| Method and path | Needs | Body → returns |
|---|---|---|
| `GET /contracts?status=` | read | → `ContractSummary[]` |
| `GET /contracts/:id` | read | → `ContractDetail` |
| `POST /contracts/:id/countersign` | `commercial.approve` | → `ContractDetail`. Needs a linked workspace. |
| `POST /contracts/:id/milestones/:index/complete` | `commercial.quote` | → `ContractDetail` |
| `POST /contracts/:id/suspend` | `finance.manage` | `{ reason }` → `ContractDetail` |
| `POST /contracts/:id/reinstate` | `finance.manage` | `{ reason }` → `ContractDetail` |
| `POST /contracts/:id/non-renewal` | `commercial.quote` | `{ reason }` → `ContractDetail` |
| `POST /contracts/:id/renewal` | `commercial.quote` | → `QuotationDetail`: a renewal quotation that starts the day after the end date |
| `GET /contracts/:id/invoices/:invoiceId/instructions` | read | → `PaymentInstructions` for an issued, unpaid invoice |
| `POST /contracts/:id/overrides` | `commercial.quote` | `{ kind, item, quantity, days, reason }` → `ContractDetail`. Lasts 1 to 30 days. |
| `POST /overrides/:id/decision` | `commercial.approve` | `{ approve, note }` → `ContractDetail` |
| `POST /overrides/:id/revoke` | `commercial.approve` | `{ reason }` → `ContractDetail` |

The rules for running a contract:

- **Going live.** A contract starts on its start date once it has the
  customer's signature, Scrubbe's countersignature and a linked workspace.
  Payment never holds up the start. Milestones are tracked, but they don't gate
  anything.
- **Suspension.** Suspending is allowed only while `collections().suspendEligible`
  is true: an invoice is at least `suspendAfterDays` overdue. It needs a reason.
  While a contract is suspended, entitlements are refused. The suspension lifts
  automatically once nothing is that far overdue, and finance can also lift it
  by hand with a reason.
- **Entitlements.** `checkEntitlement()` in `lifecycle.ts` decides whether the
  workspace may use an agent, integration or governance feature, or go over
  its unit allowances, taking live overrides into account. The product API
  should call the same logic when it enforces limits.

### Approvals inbox

`GET /approvals` returns `ApprovalItem[]`, everything waiting for a decision:
- quotation levels;
- countersignatures;
- override requests;
- bank changes;
- pending catalogue and finance publishes.

The list is the same for everyone. The console splits it into "for you" and
"for someone else" using the capability and two-person rules above.

### Catalogue, pricing rules and approval policy

`VersionedSettings<CatalogueData>`: published versions plus at most one draft.

| Method and path | Needs | Body |
|---|---|---|
| `GET /catalogue` | read | |
| `PUT /catalogue/draft` | `pricing.manage` | `CatalogueData`. Creates the draft from the latest version if there is none. Refused while pending. |
| `POST /catalogue/draft/request` | `pricing.manage` | `{ effectiveFrom, note }`. The date is today or later; the note is at least 10 characters. |
| `POST /catalogue/draft/withdraw` | `pricing.manage` | Back to draft. Anyone with the capability can send it back. |
| `POST /catalogue/draft/publish` | `pricing.manage` | Must be someone other than whoever asked |
| `DELETE /catalogue/draft` | `pricing.manage` | |

Validate with `catalogueErrors()` on both save and request.

### Finance settings

The same shape and the same flow at `/finance`, with `finance.manage`. These
are the differences:
- The request body is `{ note }`. Finance settings take effect when they are
  published.
- Validate with `financeErrors()`.
- On publish, a changed FX rate is dated that day. A rate left unchanged keeps
  its date, so the staleness check still works.

The tax rules reflect what Scrubbe Inc. is actually registered for:

| Treatment | Means | Requires |
|---|---|---|
| `charge` | Scrubbe charges the tax | Scrubbe's registration number in that jurisdiction |
| `reverse` | Reverse charge, the customer accounts for it | A valid customer tax ID. Without one, the quotation is blocked rather than taxed. |
| `none` | Nothing is charged | |

A rule for a US state takes precedence over the US country rule. See
`taxFor()` in `tax.ts`.

### Bank accounts

| Method and path | Needs | Body → returns |
|---|---|---|
| `GET /bank-accounts` | read | → `BankRegister`: confirmed accounts, one per currency at most, and every change |
| `POST /bank-accounts/changes` | `finance.manage` | `{ details, how }` → `BankRegister`. `bankErrors()` must pass, and `how` is at least 20 characters. One pending change per currency. |
| `POST /bank-changes/:id/decision` | `finance.manage` | `{ approve, note }` → `BankRegister`. Must be a second person; the note is at least 10 characters. Approving replaces the account. |
| `POST /bank-changes/:id/withdraw` | `finance.manage` | → `BankRegister`. Only the proposer can withdraw. |

There is no other way to change bank details, for any role. A customer can be
quoted or invoiced only in a currency that has a confirmed account; the
`bank` check blocks it otherwise. Mask account numbers in logs.

## Scheduled work

Run this as a daily job, and once more straight after the event that triggers
it, as noted below. Each step must be safe to run twice.

1. **Raise invoices.** On its issue date, each scheduled invoice of a
   countersigned contract becomes `issued` and gets a payment reference from
   `paymentReference(prefix, accountCode, sequence)`, for example
   `SCR-TN0007-INV000123`. Raise them in issue-date order, so the invoice
   sequence follows the calendar. Run this straight after a countersignature,
   because a backdated start can already have invoices due.
2. **Close usage months.** On the first of each month, close the previous
   month's usage for every running contract. A closed month is never
   recalculated.
3. **Bill overage.** Run `overageFor()` on the closed month. If it comes to
   more than zero, raise a separate overage invoice:
   - dated the 1st;
   - due after the contract's payment terms;
   - priced at the rates frozen in the contract;
   - taxed with the contract's tax decision.
4. **Lift suspensions.** Lift any suspension once nothing is `suspendAfterDays`
   overdue. Run this straight after a payment is recorded.
5. **Auto-renew.** If a contract with `renewal: "auto"` ends with no notice
   and no renewal, it renews on the same terms for 12 months, starting the day
   after the old end date. One-time fees and fixed one-off adjustments drop
   off; the catalogue version stays the same.
6. **Remind.** Send a reminder to the account's accounts payable contact on
   each of `reminderDays` after the due date.

## The Billing module

The commercial console sits on top of the existing per-workspace Billing
module (`/admin/billing`); it doesn't replace it.

- When the server raises a contract invoice, it also creates and issues the
  matching invoice in Billing for the linked workspace. It stores that
  invoice's ID as `ContractInvoice.billingInvoiceId`.
- Payments are recorded in Billing, as they are today. Billing's payment total
  feeds `ContractInvoice.paid` and `state`, which moves from `issued` to
  `part_paid` to `paid`.
- A Billing invoice that belongs to a contract shouldn't be edited or voided
  directly in Billing. If it must be voided, void the contract invoice, so the
  two never disagree.

## Not in this version

- Amendments: mid-term upgrades or added seats.
- Generating the PDF of quotations and invoices.
- A customer portal for e-signature.
- Stripe.
- Revenue analytics.
- The "what if" catalogue simulation.

The types leave room for all of them.
