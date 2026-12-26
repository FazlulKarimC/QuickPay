# QuickPay

Lightweight **Payment Gateway & Double-Entry Ledger Sandbox** built with Next.js 16.5 (App Router + Turbopack), React 19, TypeScript 5.9, Prisma 6.19, PostgreSQL (Neon), NextAuth v4, Tailwind CSS v4, Motion, and Vitest.

Designed to demonstrate core fintech correctness patterns without heavy infrastructure: strict state machines, append-only double-entry accounting, scoped idempotency, constant-time webhook verification, SSRF defenses, and live reconciliation invariants.

## Transaction & Money Movement Flow

```text
01 Created ──► 02 Processing ──► 03 Webhook ──► 04 Ledger ──► 05 Settled
                                                              ├─ Failed
                                                              ├─ Canceled
                                                              └─ Refunded
```

1. **Created (`POST /api/payment-intents` or Console)**: Server locks the integer amount (in paise) and returns a `PaymentIntent` (`pi_...`) with a `clientSecret`. No money moves and no ledger entries exist yet.
2. **Processing (`POST /api/payment-intents/:id/confirm` or `/checkout/[id]`)**: Transitions atomically from `created -> processing` and dispatches the payment to `/api/bank-simulator/process`, which schedules an async callback using Next.js `after()`.
3. **Webhook (`POST /api/webhooks/bank`)**: Verifies the raw body against `X-Bank-Signature` (`t=<unix_sec>,v1=<hmac_sha256>`) using `crypto.timingSafeEqual` with a 5-minute replay window, then deduplicates via `InboundWebhookEvent.eventId`.
4. **Ledger (in-transaction posting)**: On settlement or refund, writes an append-only balanced `LedgerJournal` and updates cached account balances inside the same database transaction.
5. **Settled / Terminal State + Outbound Webhook**: Signs and dispatches `payment.succeeded`, `payment.failed`, `payment.canceled`, or `payment.refunded` to the merchant's `webhookUrl` (default: built-in `/api/sandbox/webhook-sink`), logging every delivery for inspection and manual replay.

## Double-Entry Accounting Model

Every merchant owns three isolated ledger accounts (all amounts stored as strictly positive integers in **paise**, `1 INR = 100 paise`):

| Account Code | Type | Normal Side | Role |
| :--- | :--- | :--- | :--- |
| `customer_clearing` | `asset` | Debit | Funds captured from the customer / clearing rail |
| `merchant_payable` | `liability` | Credit | Net funds owed to the merchant |
| `platform_fee_revenue` | `revenue` | Credit | Platform fee revenue (`200 bps` = `2.00%`) |

### Example: Settlement of `₹1,000.00` (`100000` paise)

| Account | Direction | Amount (paise) |
| :--- | :--- | ---: |
| `customer_clearing` | `DR` | `100000` |
| `merchant_payable` | `CR` | `98000` |
| `platform_fee_revenue` | `CR` | `2000` |

### Refund Reversal (`succeeded -> refunded`)

Reversing entries negate the settlement without mutating historical records:

| Account | Direction | Amount (paise) |
| :--- | :--- | ---: |
| `customer_clearing` | `CR` | `100000` |
| `merchant_payable` | `DR` | `98000` |
| `platform_fee_revenue` | `DR` | `2000` |

### Reconciliation Invariants (`GET /api/reconcile`)

Every reconciliation check verifies:
1. For every journal: `SUM(debits) === SUM(credits)`
2. For every account: cached `balance` equals the balance recomputed from append-only `LedgerEntry` rows
3. Global accounting equation: `Assets === Liabilities + Revenue`

## Core Engineering Invariants

- **Integer minor units**: All money values are integer paise (`>= 100`), avoiding floating-point rounding drift.
- **Atomic state transitions**: `created -> processing | canceled`, `processing -> succeeded | failed`, and `succeeded -> refunded` are enforced with conditional `updateMany` checks to prevent race conditions and double-refunds.
- **Scoped idempotency keys**: `(merchantId, key, endpoint)` uniqueness with canonical JSON request hashing. Exact retries replay cached responses with `Idempotency-Replayed: true`; key reuse with a different payload returns `409 Conflict` (`idempotency_key_in_use`).
- **Two-way signed webhooks**: `t=<ts>,v1=<hex>` HMAC-SHA256 signatures verified via `crypto.timingSafeEqual`, 5-minute replay tolerance, inbound `eventId` deduplication, outbound delivery logs, and one-click replay.
- **SSRF protection**: Outbound callback/webhook URLs block private IP ranges and cloud metadata hosts, and enforce HTTPS in production (allowing `http://localhost` only when explicitly listed in `ALLOWED_CALLBACK_DOMAINS`).
- **Hashed API keys & tenant isolation**: Merchant API keys are stored as prefix + SHA-256 hash only; `/api/console/*` routes are strictly scoped to `session.user.id`.
- **Sliding-window rate limiting**: Merchant API routes are wrapped in `withApiAuth` and return `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers.

## Console & Sandbox Walkthrough

QuickPay simulates both the merchant console and the customer checkout page in one app:

1. **Create an Intent**: Open `/console/payments`, click **New Payment**, enter an amount (₹) and optional description, and click **Create Intent**. This creates a `PaymentIntent` in `created` status with no ledger movement yet.
2. **Run a Mock Payment**: In the inspector drawer that opens automatically (or by clicking any `created` row), click **Open Checkout** (`/checkout/[paymentIntentId]`). Pick a method (`Card`, `UPI`, or `Netbanking`) and a deterministic outcome (`Succeed`, `Insufficient Funds`, `Card Declined`, or `Bank Timeout`) to watch the payment flow through webhook verification, ledger posting, and outbound delivery.

Console views:
- **Overview** (`/console`) — live reconciliation status and recent activity
- **Payments** (`/console/payments`) — filterable table, create intent panel, inspector drawer with `TransactionFlowDiagram`, ledger postings, event timeline, refund/cancel actions, and webhook replay
- **Ledger** (`/console/ledger`) — account balances, journal entries, and on-demand invariant check
- **Webhooks** (`/console/webhooks`) — outbound delivery log, headers/payload inspection, signature preview, and manual replay
- **Developers** (`/console/developers`) — API key prefix + rotation, webhook URL/secret configuration, and sandbox curl snippets

## Repository Structure

```text
apps/
  quickpay-app/          # Next.js 16 App Router (API, Console, Hosted Checkout, Tests)
packages/
  db/                    # Prisma 6 schema, client export, and seed script
  eslint-config/         # Shared ESLint configuration
  typescript-config/     # Shared TypeScript configuration
```

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Copy environment templates and configure both `.env` and `packages/db/.env`:

```bash
cp .env.example .env
cp packages/db/.env.example packages/db/.env
```

Set matching `DATABASE_URL` values in both files along with `NEXTAUTH_SECRET` and `NEXTAUTH_URL="http://localhost:3000"`. If using **Neon Postgres** pooled connections (`-pooler`), append:

```text
?sslmode=require&pgbouncer=true&connect_timeout=15&pool_timeout=15
```

This avoids PgBouncer transaction-pooling errors, `channel_binding=require` handshake flakiness, and cold-start timeouts when waking an idle database.

3. Push schema and seed demo data:

```bash
npm exec --workspace=@repo/db -- prisma db push
node packages/db/prisma/seed.js
```

4. Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Demo Credentials

- **Console login**: `demo@quickpay.dev` / `password123` (or click **Open Demo Sandbox** on `/`)
- **API key (`X-API-Key`)**: `qp_test_demo_key_quickpay_2026`
- **Webhook secret**: `whsec_demo_quickpay_sandbox_2026`

## Testing & Scripts

- `npm run dev` — start the Next.js dev server on port `3000`
- `npm test` — run **21 Vitest unit tests** across 5 suites covering HMAC/crypto helpers, state machine transitions, double-entry ledger math, SSRF webhook URL validation, and gateway invariants
- `npm run lint` — run ESLint across workspaces (`--max-warnings 0`)
- `npm run build` — production Turborepo build (Next.js + TypeScript)

See [API.md](./API.md) for the complete endpoint reference, schemas, error codes, and `curl` walkthrough.
