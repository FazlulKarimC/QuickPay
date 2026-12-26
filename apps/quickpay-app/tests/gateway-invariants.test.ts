import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockDb = vi.hoisted(() => ({
    idempotencyKey: {
        findUnique: vi.fn(),
        create: vi.fn(),
    },
    inboundWebhookEvent: {
        create: vi.fn(),
    },
    paymentIntent: {
        findUnique: vi.fn(),
        updateMany: vi.fn(),
    },
    paymentEvent: {
        create: vi.fn(),
        createMany: vi.fn(),
    },
    $transaction: vi.fn(),
}));

vi.mock('@repo/db/client', () => {
    class MockPrismaClientKnownRequestError extends Error {
        code: string;
        constructor(message: string, opts: { code: string }) {
            super(message);
            this.code = opts.code;
        }
    }
    return {
        default: mockDb,
        Prisma: {
            PrismaClientKnownRequestError: MockPrismaClientKnownRequestError,
        },
    };
});

import { Prisma } from '@repo/db/client';
import { ApiError } from '../app/lib/api-error';
import { getBankWebhookSecret, hashRequestPayload, signWebhookPayload } from '../app/lib/crypto';
import { handleIdempotentRequest, isValidIdempotencyKey } from '../app/lib/idempotency';
import { processBankWebhook } from '../app/lib/services/payment';

beforeEach(() => {
    vi.clearAllMocks();
    mockDb.$transaction.mockImplementation(async (fn: (tx: typeof mockDb) => Promise<unknown>) =>
        fn(mockDb)
    );
});

describe('idempotency & webhook deduplication invariants', () => {
    it('validates idempotency key format boundaries', () => {
        expect(isValidIdempotencyKey('short_key')).toBe(false);
        expect(isValidIdempotencyKey('valid_idempotency_key_001')).toBe(true);
        expect(isValidIdempotencyKey('a'.repeat(64))).toBe(true);
        expect(isValidIdempotencyKey('a'.repeat(65))).toBe(false);
        expect(isValidIdempotencyKey('bad key with spaces 1234')).toBe(false);
    });

    it('replays cached response on matching idempotency key and payload hash', async () => {
        const payload = { amount: 50000, currency: 'INR' };
        mockDb.idempotencyKey.findUnique.mockResolvedValue({
            requestHash: hashRequestPayload(payload),
            statusCode: 201,
            responseBody: { id: 'pi_cached_123', status: 'created' },
        });

        const req = new Request('http://localhost:3000/api/payment-intents', {
            method: 'POST',
            headers: { 'Idempotency-Key': 'idem_replay_test_0001' },
        });

        const execute = vi.fn();
        const res = await handleIdempotentRequest(
            req,
            1,
            'POST /api/payment-intents',
            payload,
            execute
        );

        expect(execute).not.toHaveBeenCalled();
        expect(res.status).toBe(201);
        expect(res.headers.get('Idempotency-Replayed')).toBe('true');
        expect(await res.json()).toEqual({ id: 'pi_cached_123', status: 'created' });
    });

    it('throws 409 Conflict when idempotency key is reused with different payload', async () => {
        mockDb.idempotencyKey.findUnique.mockResolvedValue({
            requestHash: hashRequestPayload({ amount: 50000, currency: 'INR' }),
            statusCode: 201,
            responseBody: { id: 'pi_original_999' },
        });

        const req = new Request('http://localhost:3000/api/payment-intents', {
            method: 'POST',
            headers: { 'Idempotency-Key': 'idem_conflict_test_001' },
        });

        await expect(
            handleIdempotentRequest(
                req,
                1,
                'POST /api/payment-intents',
                { amount: 99900, currency: 'INR' },
                async () => ({ statusCode: 201, body: { id: 'pi_should_not_run' } })
            )
        ).rejects.toSatisfy(
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === 409 &&
                err.code === 'idempotency_key_in_use'
        );
    });

    it('rejects unsigned bank webhooks with 401 and deduplicates repeated eventIds without posting ledger', async () => {
        const rawBody = JSON.stringify({
            eventId: 'evt_dup_001',
            paymentIntentId: 'pi_abc_123',
            status: 'succeeded',
            processedAt: '2026-12-26T10:00:00.000Z',
        });

        const unsigned = await processBankWebhook(rawBody, null);
        expect(unsigned.ok).toBe(false);
        expect(unsigned.status).toBe(401);

        const ts = Math.floor(Date.now() / 1000);
        const signature = signWebhookPayload(getBankWebhookSecret(), ts, rawBody);
        const dupErr = new (Prisma.PrismaClientKnownRequestError as unknown as new (
            msg: string,
            opts: { code: string }
        ) => Error)('Unique constraint failed', { code: 'P2002' });
        mockDb.inboundWebhookEvent.create.mockRejectedValue(dupErr);

        const duplicate = await processBankWebhook(rawBody, signature);
        expect(duplicate.ok).toBe(true);
        expect(duplicate.status).toBe(200);
        expect(duplicate.body).toEqual({ received: true, duplicate: true });
        expect(mockDb.paymentIntent.updateMany).not.toHaveBeenCalled();
    });
});
