/**
 * Stripe-Grade Idempotency Handling
 * Stores (merchantId, key, endpoint) with canonical request payload hash and cached response.
 */

import db from '@repo/db/client';
import { Prisma } from '@repo/db/client';
import { Errors } from './api-error';
import { hashRequestPayload } from './crypto';

const IDEMPOTENCY_KEY_REGEX = /^[a-zA-Z0-9_-]{16,64}$/;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function parseIdempotencyKey(request: Request): string | null {
    const key = request.headers.get('Idempotency-Key');
    return key?.trim() || null;
}

export function isValidIdempotencyKey(key: string): boolean {
    return IDEMPOTENCY_KEY_REGEX.test(key);
}

/**
 * Execute an API mutation with idempotency protection.
 * - No key header: runs `execute()` directly.
 * - Existing key + matching payload hash: returns cached response with `Idempotency-Replayed: true`.
 * - Existing key + mismatched payload hash: throws 409 `idempotency_key_in_use`.
 * - New key: runs `execute()`, persists result, and returns response.
 */
export async function handleIdempotentRequest<T>(
    request: Request,
    merchantId: number,
    endpoint: string,
    payload: unknown,
    execute: () => Promise<{ statusCode: number; body: T }>
): Promise<Response> {
    const key = parseIdempotencyKey(request);

    if (!key) {
        const result = await execute();
        return Response.json(result.body, { status: result.statusCode });
    }

    if (!isValidIdempotencyKey(key)) {
        throw Errors.invalidIdempotencyKey();
    }

    const requestHash = hashRequestPayload(payload);

    const existing = await db.idempotencyKey.findUnique({
        where: {
            merchantId_key_endpoint: {
                merchantId,
                key,
                endpoint,
            },
        },
    });

    if (existing) {
        if (existing.requestHash !== requestHash) {
            const existingBody = existing.responseBody as { id?: string } | null;
            throw Errors.idempotencyKeyInUse(existingBody?.id ?? key);
        }

        return Response.json(existing.responseBody, {
            status: existing.statusCode,
            headers: {
                'Idempotency-Replayed': 'true',
            },
        });
    }

    const result = await execute();

    try {
        await db.idempotencyKey.create({
            data: {
                merchantId,
                key,
                endpoint,
                requestHash,
                statusCode: result.statusCode,
                responseBody: result.body as Prisma.InputJsonValue,
                expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
            },
        });
    } catch (err) {
        // Race condition: another concurrent request stored the same key first.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            const winner = await db.idempotencyKey.findUnique({
                where: {
                    merchantId_key_endpoint: {
                        merchantId,
                        key,
                        endpoint,
                    },
                },
            });
            if (winner) {
                if (winner.requestHash !== requestHash) {
                    const winnerBody = winner.responseBody as { id?: string } | null;
                    throw Errors.idempotencyKeyInUse(winnerBody?.id ?? key);
                }
                return Response.json(winner.responseBody, {
                    status: winner.statusCode,
                    headers: {
                        'Idempotency-Replayed': 'true',
                    },
                });
            }
        }
        throw err;
    }

    return Response.json(result.body, { status: result.statusCode });
}
