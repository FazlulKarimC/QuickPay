# QuickPay API Reference

Base URL (local): `http://localhost:3000/api`

## Health Check

`GET /health`

Public liveness endpoint.

```json
{
  "status": "ok",
  "timestamp": "2026-12-26T12:00:00.000Z",
  "service": "quickpay-gateway",
  "version": "2.0.0"
}
```

## Authentication & Rate Limiting

### Merchant API Key (`X-API-Key`)
All merchant REST endpoints (`/payment-intents*`, `/reconcile`) require the raw API key in the `X-API-Key` header. Keys are stored server-side strictly as prefix + SHA-256 hash.

```http
X-API-Key: qp_test_demo_key_quickpay_2026
```

Every response from `withApiAuth` includes sliding-window rate-limit headers:
- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Reset`

Exceeding the limit returns `429 Too Many Requests` (`rate_limit_exceeded`).

### Merchant Registration
`POST /auth/register`

Creates a new merchant account, provisions its 3 ledger accounts (`customer_clearing`, `merchant_payable`, `platform_fee_revenue`), configures the default sandbox webhook sink, and returns the raw `apiKey` **once**.

```json
{
  "name": "Demo Merchant",
  "email": "merchant@example.com",
  "password": "minimum-8-characters"
}
```

Returns `201 Created`:
```json
{
  "merchant": {
    "id": 2,
    "name": "Demo Merchant",
    "email": "merchant@example.com",
    "apiKeyPrefix": "qp_test_..."
  },
  "apiKey": "qp_test_..."
}
```

Returns `409 Conflict` if the email already exists.

### Console Session Routes (`/api/console/*`)
Used internally by the Merchant Console UI (`/console`). Authenticated via NextAuth session cookies and strictly tenant-scoped by `session.user.id`:
- `GET/POST /api/console/payment-intents`
- `GET /api/console/payment-intents/:id`
- `POST /api/console/payment-intents/:id/cancel`
- `POST /api/console/payment-intents/:id/refund`
- `GET /api/console/reconcile`
- `POST /api/console/webhooks/:id/replay`
- `POST /api/console/settings/rotate-key`
- `POST /api/console/settings/webhook`

## Idempotency

Supported on:
- `POST /payment-intents`
- `POST /payment-intents/:id/confirm`
- `POST /payment-intents/:id/refund`

```http
Idempotency-Key: order_4081_attempt_01
```

- Must match `^[a-zA-Z0-9_-]{16,64}$` (otherwise `400 invalid_idempotency_key`).
- Scoped uniquely per `(merchantId, key, endpoint)`.
- Exact retry (same key + canonical JSON payload hash) returns the cached response with header `Idempotency-Replayed: true`.
- Reusing a key with a different request body returns `409 Conflict` (`idempotency_key_in_use`).

## Payment Intents

### Create
`POST /payment-intents` (Auth: `X-API-Key`, optional `Idempotency-Key`)

Request body:
```json
{
  "amount": 50000,
  "currency": "INR",
  "description": "Order #1024",
  "metadata": { "orderId": "ORD-1024" }
}
```

Validation rules:
- `amount` (required): positive integer in paise, minimum `100` (`₹1.00`)
- `currency` (optional): defaults to `"INR"` (only `INR` supported)
- `description` (optional): trimmed string, max 160 characters
- `metadata` (optional): JSON object (`Record<string, unknown>`)

Returns `201 Created`:
```json
{
  "id": "pi_...",
  "amount": 50000,
  "feeAmount": 0,
  "currency": "INR",
  "status": "created",
  "clientSecret": "pi_..._secret_...",
  "paymentMethod": null,
  "testOutcome": null,
  "customerRef": null,
  "description": "Order #1024",
  "metadata": { "orderId": "ORD-1024" },
  "failureReason": null,
  "bankReference": null,
  "createdAt": "2026-12-26T12:00:00.000Z",
  "updatedAt": "2026-12-26T12:00:00.000Z",
  "confirmedAt": null,
  "processedAt": null,
  "refundedAt": null,
  "canceledAt": null
}
```

### List
`GET /payment-intents` (Auth: `X-API-Key`)

Query parameters:
- `status`: `created | processing | succeeded | failed | canceled | refunded`
- `limit`: integer `1`–`100` (default `20`)
- `starting_after`: cursor `PaymentIntent.id`
- `created_gte`: ISO date/timestamp lower bound
- `created_lte`: ISO date/timestamp upper bound

Returns `200 OK`:
```json
{
  "data": [ /* PaymentIntentResponse[] */ ],
  "hasMore": false
}
```

### Get Detail
`GET /payment-intents/:id` (Auth: `X-API-Key`)

Returns the full `PaymentIntent` object plus:
- `events`: lifecycle audit trail (`id`, `type`, `actor`, `detail`, `createdAt`)
- `journals`: posted double-entry journals (`id`, `type`, `description`, `createdAt`, `entries[]`)
- `webhookDeliveries`: outbound delivery attempts (`id`, `eventType`, `targetUrl`, `signature`, `requestPayload`, `responseStatus`, `responseBody`, `latencyMs`, `attempt`, `delivered`, `createdAt`)

### Confirm (`created -> processing`)
`POST /payment-intents/:id/confirm` (Auth: `X-API-Key`, optional `Idempotency-Key`)

Request body:
```json
{
  "paymentMethod": "card",
  "testOutcome": "succeed",
  "instrument": "4242",
  "customerRef": "cust_01"
}
```

- `paymentMethod` (required): `card | upi | netbanking`
- `testOutcome` (optional): `succeed | insufficient_funds | card_declined | bank_timeout`
- `instrument` (optional): trimmed string, max 64 chars
- `customerRef` (optional): trimmed string, max 64 chars

Triggers the bank simulator asynchronously via Next.js `after()`, which posts a signed webhook back to `/api/webhooks/bank`.

### Cancel (`created -> canceled`)
`POST /payment-intents/:id/cancel` (Auth: `X-API-Key`)

Cancels a `created` PaymentIntent before confirmation. Returns `400 invalid_payment_status` if already processing or terminal.

### Refund (`succeeded -> refunded`)
`POST /payment-intents/:id/refund` (Auth: `X-API-Key`, optional `Idempotency-Key`)

Atomically transitions a `succeeded` PaymentIntent to `refunded`, posts reversing double-entry ledger entries (`CR customer_clearing`, `DR merchant_payable`, `DR platform_fee_revenue`), and dispatches `payment.refunded`.

## Hosted Checkout (Public, `clientSecret`-authenticated)

Used by `/checkout/[paymentIntentId]` without requiring a merchant API key or session cookie.

### Fetch Checkout Intent
`GET /checkout/:id?secret=<clientSecret>`

Returns public intent fields (`id`, `amount`, `currency`, `status`, `paymentMethod`, `customerRef`, `description`, `failureReason`, `bankReference`, `createdAt`, `confirmedAt`, `processedAt`, `merchantName`, `events`). Returns `401` if `secret` is missing or invalid.

### Confirm from Checkout
`POST /checkout/:id/confirm`

Request body:
```json
{
  "clientSecret": "pi_..._secret_...",
  "paymentMethod": "upi",
  "testOutcome": "succeed",
  "instrument": "success@upi",
  "customerRef": "cust_01"
}
```

Returns `200 OK` with `{ id, status, paymentMethod, customerRef, failureReason }`.

## Ledger Reconciliation

`GET /reconcile` (Auth: `X-API-Key`)

Verifies every journal balances (`SUM(debits) === SUM(credits)`), every account's cached balance matches recomputed entries, and `Assets === Liabilities + Revenue`.

```json
{
  "balanced": true,
  "checkedAt": "2026-12-26T12:00:00.000Z",
  "checkedJournals": 4,
  "totalDebits": 334900,
  "totalCredits": 334900,
  "accountingEquation": {
    "assets": 334900,
    "liabilitiesPlusRevenue": 334900,
    "balanced": true
  },
  "accounts": [
    {
      "code": "customer_clearing",
      "name": "Customer Clearing",
      "type": "asset",
      "cachedBalance": 334900,
      "computedBalance": 334900,
      "inSync": true
    }
  ],
  "discrepancies": []
}
```

## Webhooks

### Signature Format
Both inbound bank callbacks and outbound merchant webhooks sign the raw body as:

```text
t=<unix_seconds>,v1=<hex_hmac_sha256>
```

The HMAC-SHA256 digest is computed over `${timestamp}.${rawBody}`, verified with `crypto.timingSafeEqual`, and checked against a **5-minute replay tolerance** window.

### Inbound Bank Callback
`POST /webhooks/bank`

- Header: `X-Bank-Signature: t=<unix_sec>,v1=<hmac_sha256>`
- Deduplicated via `InboundWebhookEvent.eventId`
- On `succeeded`, posts settlement journal (`200 bps` fee split) and transitions `processing -> succeeded` atomically

### Outbound Merchant Webhooks
Events emitted:
- `payment.succeeded`
- `payment.failed`
- `payment.canceled`
- `payment.refunded`

Headers sent:
- `X-QuickPay-Signature: t=<unix_sec>,v1=<hmac_sha256>` (signed with the merchant's `webhookSecret`)
- `X-QuickPay-Event: <event_type>`
- `X-QuickPay-Attempt: <attempt_number>`

Target URLs pass SSRF validation: private IP ranges and cloud metadata hosts are blocked, and HTTPS is required in production unless a localhost host is explicitly listed in `ALLOWED_CALLBACK_DOMAINS`.

### Built-in Sandbox Webhook Sink
`POST /sandbox/webhook-sink`

Default receiver seeded for demo and newly registered merchants. Verifies `X-QuickPay-Signature` against the merchant's `webhookSecret` and returns:

```json
{
  "verified": true,
  "eventId": "evt_out_...",
  "eventType": "payment.succeeded",
  "receivedAt": "2026-12-26T12:00:00.000Z"
}
```

### Bank Simulator Endpoints (Internal / Info)
- `GET /bank-simulator` — service info
- `GET /bank-simulator/health` — simulator configuration (`successRate`, `minDelayMs`, `maxDelayMs`)
- `POST /bank-simulator/process` — internal callback scheduler (requires `X-Bank-Internal-Secret`)

## Error Format & Codes

All API errors return a consistent JSON envelope:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Request validation failed",
    "details": {
      "amount": ["Minimum amount is INR 1 (100 paise)"]
    }
  }
}
```

| Code | HTTP Status | Description |
| :--- | :---: | :--- |
| `invalid_api_key` | `401` | Missing or invalid `X-API-Key` |
| `unauthorized` | `401` | Missing/invalid session or `clientSecret` |
| `rate_limit_exceeded` | `429` | Sliding-window rate limit exceeded (`details.retryAfter`) |
| `invalid_idempotency_key` | `400` | Key does not match `^[a-zA-Z0-9_-]{16,64}$` |
| `idempotency_key_in_use` | `409` | Same idempotency key reused with a different request body |
| `validation_error` | `400` | Request body or query failed Zod validation |
| `invalid_payment_status` | `400` | Requested transition not allowed from current status |
| `resource_not_found` | `404` | PaymentIntent or webhook delivery not found |
| `payment_failed` | `400` | Payment processing failure |
| `internal_error` | `500` | Unexpected server error |

## Quick `curl` Walkthrough

```bash
# 1. Create a PaymentIntent for ₹500.00 (50000 paise)
curl -X POST http://localhost:3000/api/payment-intents \
  -H "X-API-Key: qp_test_demo_key_quickpay_2026" \
  -H "Idempotency-Key: idem_walkthrough_001" \
  -H "Content-Type: application/json" \
  -d '{"amount":50000,"currency":"INR","description":"CLI test"}'

# 2. Confirm (triggers async bank callback -> webhook -> ledger -> outbound webhook)
curl -X POST http://localhost:3000/api/payment-intents/<id>/confirm \
  -H "X-API-Key: qp_test_demo_key_quickpay_2026" \
  -H "Content-Type: application/json" \
  -d '{"paymentMethod":"card","testOutcome":"succeed"}'

# 3. Verify double-entry ledger invariants
curl http://localhost:3000/api/reconcile \
  -H "X-API-Key: qp_test_demo_key_quickpay_2026"
```
