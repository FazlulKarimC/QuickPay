# QuickPay

Lightweight **Payment Gateway & Double-Entry Ledger Sandbox** built with Next.js 16, Prisma, PostgreSQL, and Turborepo.

Designed to demonstrate core fintech correctness patterns without heavy infrastructure:

- **Strict PaymentIntent state machine** (`created → processing → succeeded | failed | canceled | refunded`) enforced via atomic conditional `updateMany`
- **Append-only double-entry ledger** (`customer_clearing`, `merchant_payable`, `platform_fee_revenue`) with 200 bps fee splits, refund reversals, and live `/api/reconcile` invariant checks (`SUM(debits) === SUM(credits)` and `Assets === Liabilities + Revenue`)
- **Signed webhooks in both directions** (`t=<ts>,v1=<hmac_sha256>`) verified with `crypto.timingSafeEqual`, replay protection via `InboundWebhookEvent`, outbound `WebhookDelivery` logs, manual replay, and a built-in `/api/sandbox/webhook-sink`
- **Scoped idempotency keys** (`(merchantId, key, endpoint)`) with canonical JSON payload hashing (`Idempotency-Replayed: true` on match, `409 Conflict` on mismatch)
- **Deterministic hosted checkout** (`/checkout/[paymentIntentId]`) supporting Card, UPI, and Netbanking test presets
- **Hashed API keys & tenant isolation** (keys stored as prefix + SHA-256 hash; sliding-window rate limiting wired via `withApiAuth`)

## Structure

```text
apps/
  quickpay-app/     # Next.js 16 App Router (API, Console, Hosted Checkout, Tests)
packages/
  db/               # Prisma schema & seed script
  eslint-config/    # Shared ESLint config
  typescript-config/# Shared TS config
```

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Configure root `.env` with `DATABASE_URL`, `NEXTAUTH_SECRET`, and `NEXTAUTH_URL="http://localhost:3000"`.

3. Push schema & seed demo data:

```bash
npm exec --workspace=@repo/db -- prisma db push
node packages/db/prisma/seed.js
```

4. Run dev server:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Demo Credentials

- **Console login**: `demo@quickpay.dev` / `password123` (or click **Open Demo Sandbox** on `/`)
- **API key (`X-API-Key`)**: `qp_test_demo_key_quickpay_2026`
- **Webhook secret**: `whsec_demo_quickpay_sandbox_2026`

## Scripts

- `npm run dev` — start dev server on port 3000
- `npm test` — run Vitest unit tests (HMAC signatures, state machine, ledger invariants)
- `npm run lint` — run ESLint with `--max-warnings 0`
- `npm run build` — production Turborepo build

See [API.md](./API.md) for endpoint reference and `curl` examples.
