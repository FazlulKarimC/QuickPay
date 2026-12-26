/**
 * Payment Service
 * Core PaymentIntent lifecycle with strict atomic state transitions,
 * HMAC-signed bank webhooks, double-entry ledger postings, and merchant webhook dispatch.
 */

import db from '@repo/db/client';
import { Prisma } from '@repo/db/client';
import type { PaymentIntent, PaymentMethod, PaymentStatus } from '@repo/db/client';
import { Errors } from '../api-error';
import {
    generateClientSecret,
    generatePaymentIntentId,
    getBankWebhookSecret,
    verifyWebhookSignature,
} from '../crypto';
import { formatCustomerRef, resolveTestOutcome } from '../state-machine';
import type {
    ConfirmPaymentInput,
    CreatePaymentIntentInput,
    ListPaymentIntentsQuery,
} from '../validations/payment';
import { computePlatformFee, postPaymentRefund, postPaymentSettlement } from './ledger';
import { dispatchMerchantWebhook } from './webhooks';

type TransactionClient = Parameters<Parameters<typeof db.$transaction>[0]>[0];

const BANK_SIMULATOR_TIMEOUT_MS = 8000;

export interface PaymentIntentResponse {
    id: string;
    amount: number;
    feeAmount: number;
    currency: string;
    status: PaymentStatus;
    clientSecret: string;
    paymentMethod: PaymentMethod | null;
    testOutcome: string | null;
    customerRef: string | null;
    description: string | null;
    metadata: Record<string, unknown> | null;
    failureReason: string | null;
    bankReference: string | null;
    createdAt: string;
    updatedAt: string;
    confirmedAt: string | null;
    processedAt: string | null;
    refundedAt: string | null;
    canceledAt: string | null;
}

export interface PaymentEventDTO {
    id: string;
    type: string;
    actor: string;
    detail: string | null;
    createdAt: string;
}

export interface LedgerEntryDTO {
    id: string;
    accountCode: string;
    accountName: string;
    accountType: string;
    direction: 'debit' | 'credit';
    amount: number;
    createdAt: string;
}

export interface LedgerJournalDTO {
    id: string;
    type: 'payment_settlement' | 'payment_refund';
    description: string;
    createdAt: string;
    entries: LedgerEntryDTO[];
}

export interface WebhookDeliveryDTO {
    id: string;
    eventType: string;
    targetUrl: string;
    signature: string;
    requestPayload: unknown;
    responseStatus: number | null;
    responseBody: string | null;
    latencyMs: number | null;
    attempt: number;
    delivered: boolean;
    createdAt: string;
}

export interface PaymentIntentDetailResponse extends PaymentIntentResponse {
    events: PaymentEventDTO[];
    journals: LedgerJournalDTO[];
    webhookDeliveries: WebhookDeliveryDTO[];
}

export interface PublicCheckoutIntent {
    id: string;
    amount: number;
    currency: string;
    status: PaymentStatus;
    paymentMethod: PaymentMethod | null;
    customerRef: string | null;
    description: string | null;
    failureReason: string | null;
    bankReference: string | null;
    createdAt: string;
    confirmedAt: string | null;
    processedAt: string | null;
    merchantName: string;
    events: PaymentEventDTO[];
}

function toResponse(pi: PaymentIntent): PaymentIntentResponse {
    return {
        id: pi.id,
        amount: pi.amount,
        feeAmount: pi.feeAmount,
        currency: pi.currency,
        status: pi.status,
        clientSecret: pi.clientSecret,
        paymentMethod: pi.paymentMethod,
        testOutcome: pi.testOutcome,
        customerRef: pi.customerRef,
        description: pi.description,
        metadata: (pi.metadata as Record<string, unknown> | null) ?? null,
        failureReason: pi.failureReason,
        bankReference: pi.bankReference,
        createdAt: pi.createdAt.toISOString(),
        updatedAt: pi.updatedAt.toISOString(),
        confirmedAt: pi.confirmedAt?.toISOString() ?? null,
        processedAt: pi.processedAt?.toISOString() ?? null,
        refundedAt: pi.refundedAt?.toISOString() ?? null,
        canceledAt: pi.canceledAt?.toISOString() ?? null,
    };
}

function webhookPayloadData(pi: PaymentIntent): Record<string, unknown> {
    return {
        id: pi.id,
        amount: pi.amount,
        feeAmount: pi.feeAmount,
        currency: pi.currency,
        status: pi.status,
        paymentMethod: pi.paymentMethod,
        description: pi.description,
        bankReference: pi.bankReference,
        failureReason: pi.failureReason,
        metadata: pi.metadata,
    };
}

function formatInr(paise: number): string {
    return `INR ${(paise / 100).toFixed(2)}`;
}

/**
 * Create a new PaymentIntent in `created` status and record its initial event.
 */
export async function createPaymentIntent(
    merchantId: number,
    data: CreatePaymentIntentInput,
    actor: 'merchant_api' | 'console' = 'merchant_api'
): Promise<PaymentIntentResponse> {
    const id = generatePaymentIntentId();
    const clientSecret = generateClientSecret();

    const pi = await db.$transaction(async (tx: TransactionClient) => {
        const created = await tx.paymentIntent.create({
            data: {
                id,
                merchantId,
                amount: data.amount,
                feeAmount: 0,
                currency: data.currency || 'INR',
                status: 'created',
                clientSecret,
                description: data.description ?? null,
                metadata: (data.metadata ?? {}) as Prisma.InputJsonValue,
            },
        });

        await tx.paymentEvent.create({
            data: {
                paymentIntentId: created.id,
                type: 'intent.created',
                actor,
                detail: `Created for ${formatInr(created.amount)}`,
            },
        });

        return created;
    });

    return toResponse(pi);
}

/**
 * Fetch a single PaymentIntent for a merchant.
 */
export async function getPaymentIntent(
    id: string,
    merchantId: number
): Promise<PaymentIntentResponse> {
    const pi = await db.paymentIntent.findFirst({
        where: { id, merchantId },
    });
    if (!pi) {
        throw Errors.notFound('Payment intent');
    }
    return toResponse(pi);
}

/**
 * Fetch full inspectable PaymentIntent detail including timeline events,
 * double-entry ledger journals, and outbound webhook deliveries.
 */
export async function getPaymentIntentDetail(
    id: string,
    merchantId: number
): Promise<PaymentIntentDetailResponse> {
    const pi = await db.paymentIntent.findFirst({
        where: { id, merchantId },
        include: {
            events: {
                orderBy: { createdAt: 'asc' },
            },
            journals: {
                orderBy: { createdAt: 'asc' },
                include: {
                    entries: {
                        include: { account: true },
                    },
                },
            },
            webhookDeliveries: {
                orderBy: { createdAt: 'desc' },
            },
        },
    });

    if (!pi) {
        throw Errors.notFound('Payment intent');
    }

    return {
        ...toResponse(pi),
        events: pi.events.map((e) => ({
            id: e.id,
            type: e.type,
            actor: e.actor,
            detail: e.detail,
            createdAt: e.createdAt.toISOString(),
        })),
        journals: pi.journals.map((j) => ({
            id: j.id,
            type: j.type,
            description: j.description,
            createdAt: j.createdAt.toISOString(),
            entries: j.entries.map((entry) => ({
                id: entry.id,
                accountCode: entry.account.code,
                accountName: entry.account.name,
                accountType: entry.account.type,
                direction: entry.direction,
                amount: entry.amount,
                createdAt: entry.createdAt.toISOString(),
            })),
        })),
        webhookDeliveries: pi.webhookDeliveries.map((w) => ({
            id: w.id,
            eventType: w.eventType,
            targetUrl: w.targetUrl,
            signature: w.signature,
            requestPayload: w.requestPayload,
            responseStatus: w.responseStatus,
            responseBody: w.responseBody,
            latencyMs: w.latencyMs,
            attempt: w.attempt,
            delivered: w.delivered,
            createdAt: w.createdAt.toISOString(),
        })),
    };
}

/**
 * List PaymentIntents with optional status filter, date range, and cursor pagination.
 */
export async function listPaymentIntents(
    merchantId: number,
    query: Partial<ListPaymentIntentsQuery> = {}
): Promise<{ data: PaymentIntentResponse[]; hasMore: boolean }> {
    const where: Prisma.PaymentIntentWhereInput = { merchantId };

    if (query.status) {
        where.status = query.status;
    }

    if (query.created_gte || query.created_lte) {
        where.createdAt = {
            ...(query.created_gte ? { gte: query.created_gte } : {}),
            ...(query.created_lte ? { lte: query.created_lte } : {}),
        };
    }

    const limit = query.limit ?? 20;
    const rows = await db.paymentIntent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit + 1,
        ...(query.starting_after
            ? {
                  skip: 1,
                  cursor: { id: query.starting_after },
              }
            : {}),
    });

    const hasMore = rows.length > limit;
    return {
        data: rows.slice(0, limit).map(toResponse),
        hasMore,
    };
}

/**
 * Safe public view for Hosted Checkout.
 */
export async function getPublicCheckoutIntent(
    id: string,
    secret?: string | null
): Promise<PublicCheckoutIntent> {
    const pi = await db.paymentIntent.findUnique({
        where: { id },
        include: {
            merchant: { select: { name: true } },
            events: { orderBy: { createdAt: 'asc' } },
        },
    });

    if (!pi) {
        throw Errors.notFound('Payment intent');
    }

    if (secret && pi.clientSecret !== secret) {
        throw Errors.unauthorized('Invalid clientSecret');
    }

    return {
        id: pi.id,
        amount: pi.amount,
        currency: pi.currency,
        status: pi.status,
        paymentMethod: pi.paymentMethod,
        customerRef: pi.customerRef,
        description: pi.description,
        failureReason: pi.failureReason,
        bankReference: pi.bankReference,
        createdAt: pi.createdAt.toISOString(),
        confirmedAt: pi.confirmedAt?.toISOString() ?? null,
        processedAt: pi.processedAt?.toISOString() ?? null,
        merchantName: pi.merchant.name,
        events: pi.events.map((e) => ({
            id: e.id,
            type: e.type,
            actor: e.actor,
            detail: e.detail,
            createdAt: e.createdAt.toISOString(),
        })),
    };
}

/**
 * Confirm a PaymentIntent atomically (`created` -> `processing`) and trigger the bank simulator.
 */
export async function confirmPayment(
    id: string,
    merchantId: number,
    input: ConfirmPaymentInput,
    actor: 'merchant_api' | 'checkout' | 'console' = 'merchant_api',
    originBaseUrl?: string
): Promise<PaymentIntentResponse> {
    const resolvedOutcome = resolveTestOutcome(
        input.paymentMethod,
        input.instrument ?? input.customerRef,
        input.testOutcome
    );
    const customerRef =
        input.customerRef?.trim() || formatCustomerRef(input.paymentMethod, input.instrument);

    const updated = await db.$transaction(async (tx: TransactionClient) => {
        const res = await tx.paymentIntent.updateMany({
            where: {
                id,
                merchantId,
                status: 'created',
            },
            data: {
                status: 'processing',
                paymentMethod: input.paymentMethod,
                testOutcome: resolvedOutcome,
                customerRef,
                confirmedAt: new Date(),
            },
        });

        if (res.count === 0) {
            const existing = await tx.paymentIntent.findFirst({
                where: { id, merchantId },
            });
            if (!existing) {
                throw Errors.notFound('Payment intent');
            }
            throw Errors.invalidPaymentStatus(existing.status, ['created']);
        }

        const fresh = await tx.paymentIntent.findUnique({ where: { id } });
        if (!fresh) {
            throw Errors.notFound('Payment intent');
        }

        await tx.paymentEvent.create({
            data: {
                paymentIntentId: id,
                type: 'intent.confirmed',
                actor,
                detail: `Confirmed via ${input.paymentMethod} (scenario: ${resolvedOutcome})`,
            },
        });

        return fresh;
    });

    const baseUrl = (originBaseUrl || process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(
        /\/$/,
        ''
    );
    const bankSimulatorUrl = `${baseUrl}/api/bank-simulator/process`;
    const callbackUrl = `${baseUrl}/api/webhooks/bank`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), BANK_SIMULATOR_TIMEOUT_MS);

    try {
        const response = await fetch(bankSimulatorUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Bank-Internal-Secret': getBankWebhookSecret(),
            },
            body: JSON.stringify({
                paymentIntentId: id,
                amount: updated.amount,
                method: input.paymentMethod,
                testOutcome: resolvedOutcome,
                callbackUrl,
            }),
            signal: controller.signal,
        });

        if (!response.ok) {
            await markSimulatorDispatchFailed(id, `Bank simulator rejected request (${response.status})`);
            const failed = await db.paymentIntent.findUnique({ where: { id } });
            if (failed) return toResponse(failed);
        }
    } catch (err) {
        const reason =
            err instanceof Error && err.name === 'AbortError'
                ? 'Bank simulator request timed out'
                : `Failed to reach bank simulator: ${err instanceof Error ? err.message : String(err)}`;
        await markSimulatorDispatchFailed(id, reason);
        const failed = await db.paymentIntent.findUnique({ where: { id } });
        if (failed) return toResponse(failed);
    } finally {
        clearTimeout(timeoutId);
    }

    return toResponse(updated);
}

async function markSimulatorDispatchFailed(id: string, reason: string) {
    await db.$transaction(async (tx: TransactionClient) => {
        const updated = await tx.paymentIntent.updateMany({
            where: { id, status: 'processing' },
            data: {
                status: 'failed',
                processedAt: new Date(),
                failureReason: reason,
            },
        });
        if (updated.count > 0) {
            await tx.paymentEvent.create({
                data: {
                    paymentIntentId: id,
                    type: 'intent.failed',
                    actor: 'system',
                    detail: reason,
                },
            });
        }
    });
}

interface BankCallbackPayload {
    eventId: string;
    paymentIntentId: string;
    status: 'succeeded' | 'failed';
    processedAt: string;
    bankReference?: string;
    failureReason?: string;
}

/**
 * Verify and process an inbound signed bank webhook atomically.
 * Guarantees idempotent deduplication via `InboundWebhookEvent.eventId`
 * and atomic state transition (`processing` -> `succeeded | failed`) inside a single DB transaction.
 */
export async function processBankWebhook(
    rawBody: string,
    signatureHeader: string | null
): Promise<
    | { ok: true; status: number; body: Record<string, unknown> }
    | { ok: false; status: number; body: Record<string, unknown> }
> {
    const verification = verifyWebhookSignature(
        getBankWebhookSecret(),
        signatureHeader,
        rawBody
    );

    if (!verification.valid) {
        return {
            ok: false,
            status: 401,
            body: {
                error: {
                    code: 'unauthorized',
                    message: `Invalid webhook signature: ${verification.reason}`,
                },
            },
        };
    }

    let payload: BankCallbackPayload;
    try {
        payload = JSON.parse(rawBody) as BankCallbackPayload;
    } catch {
        return {
            ok: false,
            status: 400,
            body: { error: { code: 'validation_error', message: 'Invalid JSON payload' } },
        };
    }

    if (
        !payload.eventId ||
        !payload.paymentIntentId ||
        (payload.status !== 'succeeded' && payload.status !== 'failed') ||
        !payload.processedAt
    ) {
        return {
            ok: false,
            status: 400,
            body: {
                error: {
                    code: 'validation_error',
                    message: 'Missing required fields: eventId, paymentIntentId, status, processedAt',
                },
            },
        };
    }

    const txResult = await db.$transaction(async (tx: TransactionClient) => {
        // 1. Deduplicate by eventId inside transaction
        try {
            await tx.inboundWebhookEvent.create({
                data: {
                    eventId: payload.eventId,
                    paymentIntentId: payload.paymentIntentId,
                    status: payload.status,
                },
            });
        } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
                return { duplicate: true as const };
            }
            throw err;
        }

        const existing = await tx.paymentIntent.findUnique({
            where: { id: payload.paymentIntentId },
        });
        if (!existing) {
            return { notFound: true as const };
        }

        const feeAmount = payload.status === 'succeeded' ? computePlatformFee(existing.amount) : 0;

        // 2. Atomic conditional transition: processing -> succeeded | failed
        const updated = await tx.paymentIntent.updateMany({
            where: {
                id: payload.paymentIntentId,
                status: 'processing',
            },
            data: {
                status: payload.status,
                feeAmount,
                processedAt: new Date(payload.processedAt),
                bankReference: payload.bankReference ?? null,
                failureReason:
                    payload.status === 'failed'
                        ? payload.failureReason || 'Payment declined'
                        : null,
            },
        });

        if (updated.count === 0) {
            return { alreadyProcessed: true as const, currentStatus: existing.status };
        }

        await tx.paymentEvent.create({
            data: {
                paymentIntentId: existing.id,
                type: 'bank.callback_verified',
                actor: 'bank_simulator',
                detail:
                    payload.status === 'succeeded'
                        ? `HMAC-SHA256 verified (${payload.bankReference ?? 'OK'})`
                        : `Declined: ${payload.failureReason ?? 'Payment failed'}`,
            },
        });

        if (payload.status === 'succeeded') {
            const journal = await postPaymentSettlement(tx, {
                id: existing.id,
                merchantId: existing.merchantId,
                amount: existing.amount,
                feeAmount,
            });

            await tx.paymentEvent.createMany({
                data: [
                    {
                        paymentIntentId: existing.id,
                        type: 'ledger.posted',
                        actor: 'system',
                        detail: `Journal ${journal.id} (fee: ${formatInr(feeAmount)})`,
                    },
                    {
                        paymentIntentId: existing.id,
                        type: 'intent.succeeded',
                        actor: 'system',
                        detail: 'Payment settled',
                    },
                ],
            });
        } else {
            await tx.paymentEvent.create({
                data: {
                    paymentIntentId: existing.id,
                    type: 'intent.failed',
                    actor: 'system',
                    detail: 'No ledger entries posted',
                },
            });
        }

        const fresh = await tx.paymentIntent.findUnique({ where: { id: existing.id } });
        return { duplicate: false as const, intent: fresh! };
    });

    if ('notFound' in txResult) {
        return {
            ok: false,
            status: 404,
            body: { error: { code: 'resource_not_found', message: 'Payment intent not found' } },
        };
    }

    if (txResult.duplicate) {
        return {
            ok: true,
            status: 200,
            body: { received: true, duplicate: true },
        };
    }

    if ('alreadyProcessed' in txResult) {
        return {
            ok: true,
            status: 200,
            body: { received: true, alreadyProcessed: true, status: txResult.currentStatus },
        };
    }

    // 3. Dispatch signed outbound webhook to merchant after DB commit
    const intent = txResult.intent;
    try {
        await dispatchMerchantWebhook(
            intent.merchantId,
            intent.id,
            intent.status === 'succeeded' ? 'payment.succeeded' : 'payment.failed',
            webhookPayloadData(intent)
        );
    } catch (err) {
        console.error('[Payment] Failed to dispatch merchant webhook:', err);
    }

    return {
        ok: true,
        status: 200,
        body: {
            received: true,
            paymentIntentId: intent.id,
            newStatus: intent.status,
        },
    };
}

/**
 * Cancel a PaymentIntent (`created` -> `canceled`).
 */
export async function cancelPayment(
    id: string,
    merchantId: number,
    actor: 'merchant_api' | 'console' = 'merchant_api'
): Promise<PaymentIntentResponse> {
    const intent = await db.$transaction(async (tx: TransactionClient) => {
        const res = await tx.paymentIntent.updateMany({
            where: {
                id,
                merchantId,
                status: 'created',
            },
            data: {
                status: 'canceled',
                canceledAt: new Date(),
            },
        });

        if (res.count === 0) {
            const existing = await tx.paymentIntent.findFirst({ where: { id, merchantId } });
            if (!existing) throw Errors.notFound('Payment intent');
            throw Errors.invalidPaymentStatus(existing.status, ['created']);
        }

        await tx.paymentEvent.create({
            data: {
                paymentIntentId: id,
                type: 'intent.canceled',
                actor,
                detail: 'Payment intent canceled prior to confirmation',
            },
        });

        return (await tx.paymentIntent.findUnique({ where: { id } }))!;
    });

    try {
        await dispatchMerchantWebhook(
            intent.merchantId,
            intent.id,
            'payment.canceled',
            webhookPayloadData(intent)
        );
    } catch (err) {
        console.error('[Payment] Failed to dispatch cancel webhook:', err);
    }

    return toResponse(intent);
}

/**
 * Refund a settled PaymentIntent (`succeeded` -> `refunded`) and post balanced reversing ledger entries.
 */
export async function refundPayment(
    id: string,
    merchantId: number,
    actor: 'merchant_api' | 'console' = 'merchant_api'
): Promise<PaymentIntentResponse> {
    const intent = await db.$transaction(async (tx: TransactionClient) => {
        const res = await tx.paymentIntent.updateMany({
            where: {
                id,
                merchantId,
                status: 'succeeded',
            },
            data: {
                status: 'refunded',
                refundedAt: new Date(),
            },
        });

        if (res.count === 0) {
            const existing = await tx.paymentIntent.findFirst({ where: { id, merchantId } });
            if (!existing) throw Errors.notFound('Payment intent');
            throw Errors.invalidPaymentStatus(existing.status, ['succeeded']);
        }

        const fresh = (await tx.paymentIntent.findUnique({ where: { id } }))!;

        const journal = await postPaymentRefund(tx, {
            id: fresh.id,
            merchantId: fresh.merchantId,
            amount: fresh.amount,
            feeAmount: fresh.feeAmount,
        });

        await tx.paymentEvent.createMany({
            data: [
                {
                    paymentIntentId: id,
                    type: 'ledger.posted',
                    actor,
                    detail: `Reversal journal ${journal.id} posted`,
                },
                {
                    paymentIntentId: id,
                    type: 'intent.refunded',
                    actor,
                    detail: `Full refund of ${formatInr(fresh.amount)} issued`,
                },
            ],
        });

        return fresh;
    });

    try {
        await dispatchMerchantWebhook(
            intent.merchantId,
            intent.id,
            'payment.refunded',
            webhookPayloadData(intent)
        );
    } catch (err) {
        console.error('[Payment] Failed to dispatch refund webhook:', err);
    }

    return toResponse(intent);
}
