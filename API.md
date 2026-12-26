# QuickPay API Reference

Base URL (local): `http://localhost:3000/api`

## Authentication

Merchant API endpoints require a raw API key (stored server-side as SHA-256 hash):

```http
X-API-Key: qp_test_demo_key_quickpay_2026
```

Every authenticated response includes rate-limit headers:
- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Reset`

## Idempotency

Supported on `POST /payment-intents`, `POST /payment-intents/:id/confirm`, and `POST /payment-intents/:id/refund`:

```http
Idempotency-Key: order_4081_attempt_01
```

- Must be 16–64 chars matching `[a-zA-Z0-9_-]`.
- Exact retry (same key + canonical JSON hash) returns the cached response with `Idempotency-Replayed: true`.
- Reusing a key with a different body returns `409 Conflict` (`idempotency_key_in_use`).

## Payment Intents

### Create
`POST /payment-intents`

```json
{
  "amount": 50000,
  "currency": "INR",
  "description": "Order #1024",
  "metadata": { "orderId": "ORD-1024" }
}
```

### List
`GET /payment-intents?status=succeeded&limit=20&starting_after=<id>`

### Get Detail (events + ledger journals + webhook deliveries)
`GET /payment-intents/:id`

### Confirm (`created -> processing`)
`POST /payment-intents/:id/confirm`

```json
{
  "paymentMethod": "card",
  "testOutcome": "succeed"
}
```

Allowed `paymentMethod`: `card | upi | netbanking`.
Allowed `testOutcome`: `succeed | insufficient_funds | card_declined | bank_timeout`.

### Cancel (`created -> canceled`)
`POST /payment-intents/:id/cancel`

### Refund (`succeeded -> refunded`, posts reversing ledger entries)
`POST /payment-intents/:id/refund`

## Ledger Reconciliation

`GET /reconcile` (Auth: `X-API-Key`)

Returns:
- `balanced`: `boolean`
- `checkedJournals`: `number`
- `totalDebits` / `totalCredits`
- `accountingEquation`: `{ assets, liabilitiesPlusRevenue, balanced }`
- `accounts`: cached vs recomputed balances
- `discrepancies`: `string[]`

## Webhooks

### Inbound Bank Callback
`POST /webhooks/bank`
- Requires valid `X-Bank-Signature: t=<unix_sec>,v1=<hmac_sha256>` header verified with constant-time comparison and 5-minute replay tolerance.
- Deduplicated via `InboundWebhookEvent.eventId`.

### Outbound Merchant Sink (Sandbox)
`POST /sandbox/webhook-sink`
- Built-in receiver verifying `X-QuickPay-Signature` against the merchant's `webhookSecret`.

## Quick `curl` Walkthrough

```bash
# 1. Create
curl -X POST http://localhost:3000/api/payment-intents \
  -H "X-API-Key: qp_test_demo_key_quickpay_2026" \
  -H "Idempotency-Key: idem_walkthrough_001" \
  -H "Content-Type: application/json" \
  -d '{"amount":50000,"currency":"INR","description":"CLI test"}'

# 2. Confirm (succeed)
curl -X POST http://localhost:3000/api/payment-intents/<id>/confirm \
  -H "X-API-Key: qp_test_demo_key_quickpay_2026" \
  -H "Content-Type: application/json" \
  -d '{"paymentMethod":"card","testOutcome":"succeed"}'

# 3. Verify ledger invariant
curl http://localhost:3000/api/reconcile \
  -H "X-API-Key: qp_test_demo_key_quickpay_2026"
```
