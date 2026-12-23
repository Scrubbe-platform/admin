# Scrubbe Admin Console

Internal console for the people who run Scrubbe: moderate workspaces and users,
review activity and incidents, manage commercial billing, publish blog posts and
job openings, run the communications library, work the inbox and waitlist, and
manage staff. Live at **https://admin.internal.scrubbe.com**.

It has no API of its own. Everything goes through the Scrubbe API under
`/api/v1/admin/*` (server: `server/src/modules/platform-admin/`), which is the
authority for every permission check and writes the staff audit log.

```bash
cp .env.example .env.local   # NEXT_PUBLIC_API_BASE_URL, defaults to https://api.scrubbe.com
npm install
npm run dev                  # http://localhost:3000
npm run typecheck
npm run build
```

## Access model

Staff accounts are separate from workspace accounts. A workspace user, even a
workspace owner, cannot sign in here or call any `/admin` endpoint.

| Role | Can |
|---|---|
| Owner | Everything, including staff accounts and console security |
| Administrator | Moderation, content and commercial records; not staff management |
| Support | Read workspaces and users, suspend users, inbox and waitlist |
| Finance | Commercial records and subscriptions; workspaces read-only |
| Editor | Blog, careers and the communications library |

The sidebar and pages hide what a role can't use (`src/types/user.ts` mirrors the
server's capability map), but the server enforces it regardless.

The commercial console splits commercial work further. Owners can do all of it.
Administrators quote, approve at the commercial level, countersign and manage
pricing. Finance approves at the financial level and manages tax, rates, bank
accounts and suspension. Executive approval is for owners only. The full matrix
is in [docs/commercial-api.md](docs/commercial-api.md#capabilities).

- **Two-factor authentication is mandatory.** First sign-in enrols an
  authenticator app (QR code); every later sign-in asks for a code.
- **Sessions** are server-side (`AdminSession`): refresh tokens rotate, idle and
  absolute timeouts come from console settings, and any session can be ended
  from Account. Deactivating a staff member ends all of theirs immediately.
- **Lockout**: 5 failed sign-ins lock the account for 15 minutes.
- **Optional IP allowlist** in Settings.
- **New staff** are invited from Team. The invite link sets a password once and
  expires; nobody else ever sees it.
- **Every staff action** (suspensions, role changes, publishes, billing changes,
  sign-ins) is recorded with who, what, when, from where, and why where a reason
  is required. See Audit.

### First owner

On an empty staff table the API creates the first owner at startup when
`STAFF_BOOTSTRAP_EMAIL` is set (`server/scripts/seed-waitlist-admin.cjs`). That
owner sets a password through "Forgot password", then enrols two-factor.

## Moderation

Suspending a user or a whole workspace takes effect at once everywhere: API
requests, sign-in, token refresh, sockets and API keys all refuse it, and the
workspace app signs the person out with an explanation. Lifting a suspension
restores access; "Sign out everywhere" ends a user's sessions without suspending them.

## Commercial console

Enterprise contracts run from quotation to cash under Revenue: Quotations,
Approvals, Contracts and Accounts, with Pricing and Finance under Commercial
settings. Every customer contracts with **Scrubbe Inc.** It invoices in USD,
GBP or EUR, but only in a currency that has a bank account confirmed by two
finance people.

1. **Account.** Legal and tax details, an assessment of the customer's
   environment, and the workspace it will run in.
2. **Quotation.** Five stages: assessment, scope, terms, review and issue.
   The rules engine recommends a package, prices it against the published
   catalogue and finance settings, and blocks anything that can't be invoiced
   correctly, such as a missing VAT ID, a stale exchange rate or no bank account
   in the currency. Discounts, low margins, large deals and non-standard terms
   need commercial, financial or executive approval. The approver is never the
   author or the person who submitted it.
3. **Acceptance.** Staff record the customer's signature and the reference of
   the signed copy. A second person countersigns. The contract starts on its
   start date. Payment terms are honoured, so payment never holds up the
   start.
4. **Running the contract.** Invoices are raised on schedule. Each month's
   usage is closed on the 1st, and any overage goes on its own invoice at the
   contracted rates. An invoice 30 days overdue lets finance suspend service
   with a reason; paying lifts it. A renewal starts the day after the end date.

The API isn't on the server yet, so until it is these screens show empty states.
[docs/commercial-api.md](docs/commercial-api.md) is the contract for building it.
[docs/commercial-console-plan.md](docs/commercial-console-plan.md) is the plan
for getting it live.

## Deployment

AWS Amplify (app `scrubbe-admin`, `us-east-1`), built from `main` of this
repository with `amplify.yml`. Environment: `NEXT_PUBLIC_API_BASE_URL=https://api.scrubbe.com`.
Custom domain `admin.internal.scrubbe.com`. Pushing to `main` deploys.

Responses carry a strict CSP, `X-Frame-Options: DENY`, HSTS and
`X-Robots-Tag: noindex` (`next.config.mjs`).

## Code map

- `src/lib/api/endpoints.ts`: every backend path the console calls.
- `src/lib/api/client.ts`: envelope unwrapping (`{ success, message, data }`),
  single-flight token refresh, server error messages surfaced verbatim.
- `src/app/(console)/`: one folder per page; `(comms)` is the communications library,
  `(commercial)` the commercial console.
- `src/lib/commercial/`: the commercial rules, as plain TypeScript with no I/O.
  - `engine.ts`: recommendation, pricing, checks and approvals.
  - `tax.ts`, `bank.ts`: tax decisions and bank-detail validation.
  - `lifecycle.ts`: collections, renewals, usage and entitlements.
  - `settings.ts`: settings validation.
- `src/components/console/kit.tsx`: shared tables, filters and confirm-with-reason dialogs.
- `src/hooks/useComms.ts`, `src/hooks/useAcquisition.ts`: server-backed stores
  with optimistic concurrency (a stale save gets a 409 and asks you to reload).
