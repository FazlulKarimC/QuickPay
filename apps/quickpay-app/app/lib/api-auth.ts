/**
 * API Key Authentication & Rate Limiting Module
 * Authenticates merchants via SHA-256 hashed X-API-Key header and enforces rate limits.
 */

import db from '@repo/db/client';
import type { Merchant } from '@repo/db/client';
import { ApiError, Errors } from './api-error';
import { hashApiKey } from './crypto';
import { checkRateLimit, getRateLimitHeaders, RateLimitDefaults } from './rate-limit';

export function parseApiKey(request: Request): string | null {
    const apiKey = request.headers.get('X-API-Key');
    return apiKey?.trim() || null;
}

export async function authenticateMerchant(apiKey: string): Promise<Merchant | null> {
    try {
        const apiKeyHash = hashApiKey(apiKey);
        return await db.merchant.findUnique({
            where: { apiKeyHash },
        });
    } catch (error) {
        console.error('Merchant authentication failed:', error);
        return null;
    }
}

export interface AuthenticatedContext {
    merchant: Merchant;
}

function appendHeaders(response: Response, headers: Record<string, string>): Response {
    const nextHeaders = new Headers(response.headers);
    for (const [k, v] of Object.entries(headers)) {
        nextHeaders.set(k, v);
    }
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: nextHeaders,
    });
}

/**
 * Higher-order wrapper for merchant API routes.
 * Validates X-API-Key via SHA-256 hash lookup and enforces sliding-window rate limiting.
 */
export function withApiAuth(
    handler: (
        request: Request,
        context: AuthenticatedContext & { params?: Promise<Record<string, string>> }
    ) => Promise<Response>
) {
    return async (
        request: Request,
        routeContext?: { params?: Promise<Record<string, string>> }
    ): Promise<Response> => {
        let rateHeaders: Record<string, string> = {};

        try {
            const apiKey = parseApiKey(request);
            if (!apiKey) {
                throw Errors.invalidApiKey();
            }

            const merchant = await authenticateMerchant(apiKey);
            if (!merchant) {
                throw Errors.invalidApiKey();
            }

            const rateResult = await checkRateLimit(`merchant:${merchant.id}`, {
                limit: RateLimitDefaults.API_LIMIT,
                windowMs: RateLimitDefaults.WINDOW_MS,
            });
            rateHeaders = getRateLimitHeaders(rateResult);

            if (!rateResult.allowed) {
                return appendHeaders(
                    Errors.rateLimitExceeded(rateResult.retryAfter ?? 60).toResponse(),
                    rateHeaders
                );
            }

            const response = await handler(request, { merchant, params: routeContext?.params });
            return appendHeaders(response, rateHeaders);
        } catch (error) {
            if (error instanceof ApiError) {
                return appendHeaders(error.toResponse(), rateHeaders);
            }
            console.error('Unhandled API error:', error);
            return appendHeaders(Errors.internal().toResponse(), rateHeaders);
        }
    };
}
