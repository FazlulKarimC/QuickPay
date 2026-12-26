/**
 * Outbound Merchant Webhook Delivery & SSRF Protection
 */

import db from '@repo/db/client';
import { Prisma } from '@repo/db/client';
import { generateEventId, signWebhookPayload } from '../crypto';
import { Errors } from '../api-error';

const ALLOWED_CALLBACK_DOMAINS = new Set(
    (process.env.ALLOWED_CALLBACK_DOMAINS || 'localhost:3000')
        .split(',')
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean)
);

const BLOCKED_HOSTS = new Set([
    'localhost',
    '127.0.0.1',
    '0.0.0.0',
    '::1',
    '169.254.169.254',
    '169.254.170.2',
    'metadata.google.internal',
    'metadata.gcp.internal',
]);

const BLOCKED_IP_PATTERNS = [
    /^10\./,
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
    /^192\.168\./,
    /^fc00:/i,
    /^fe80:/i,
];

/**
 * Validate outbound webhook/callback URL against SSRF attempts.
 */
export function validateWebhookUrl(
    urlString: string
): { valid: true; url: URL } | { valid: false; reason: string } {
    let url: URL;
    try {
        url = new URL(urlString);
    } catch {
        return { valid: false, reason: 'Invalid URL format' };
    }

    const hostname = url.hostname.toLowerCase();
    const hostWithPort = url.port ? `${hostname}:${url.port}` : hostname;
    const isProduction = process.env.NODE_ENV === 'production';
    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
    const isExplicitlyAllowed =
        ALLOWED_CALLBACK_DOMAINS.has(hostname) || ALLOWED_CALLBACK_DOMAINS.has(hostWithPort);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return { valid: false, reason: 'Only HTTP/HTTPS protocols are allowed' };
    }

    if (isProduction && url.protocol !== 'https:' && !(isLocalhost && isExplicitlyAllowed)) {
        return { valid: false, reason: 'HTTPS is required in production' };
    }

    if (!isProduction && isLocalhost) {
        return { valid: true, url };
    }

    if (isExplicitlyAllowed) {
        return { valid: true, url };
    }

    if (BLOCKED_HOSTS.has(hostname)) {
        return { valid: false, reason: `Blocked hostname: ${hostname}` };
    }

    for (const pattern of BLOCKED_IP_PATTERNS) {
        if (pattern.test(hostname)) {
            return { valid: false, reason: `Blocked private IP range: ${hostname}` };
        }
    }

    return { valid: true, url };
}

export type OutboundWebhookEventType =
    | 'payment.succeeded'
    | 'payment.failed'
    | 'payment.canceled'
    | 'payment.refunded';

/**
 * Sign and deliver a webhook event to the merchant's configured webhookUrl,
 * persisting the delivery log and payment event timeline entry.
 */
export async function dispatchMerchantWebhook(
    merchantId: number,
    paymentIntentId: string,
    eventType: OutboundWebhookEventType,
    data: Record<string, unknown>,
    attempt = 1,
    overridePayload?: Record<string, unknown>
) {
    const merchant = await db.merchant.findUnique({
        where: { id: merchantId },
    });

    if (!merchant || !merchant.webhookUrl) {
        return null;
    }

    const validation = validateWebhookUrl(merchant.webhookUrl);
    if (!validation.valid) {
        console.warn(`[Webhook] Blocked merchant URL ${merchant.webhookUrl}: ${validation.reason}`);
        return db.webhookDelivery.create({
            data: {
                merchantId,
                paymentIntentId,
                eventType,
                targetUrl: merchant.webhookUrl,
                signature: 'blocked',
                requestPayload: (overridePayload ?? data) as Prisma.InputJsonValue,
                responseStatus: null,
                responseBody: `Blocked by URL validator: ${validation.reason}`,
                latencyMs: 0,
                attempt,
                delivered: false,
            },
        });
    }

    const payload: Record<string, unknown> = overridePayload ?? {
        id: generateEventId('evt_out'),
        type: eventType,
        merchantId,
        createdAt: new Date().toISOString(),
        data,
    };

    const rawBody = JSON.stringify(payload);
    const timestampSec = Math.floor(Date.now() / 1000);
    const signature = signWebhookPayload(merchant.webhookSecret, timestampSec, rawBody);

    const start = Date.now();
    let responseStatus: number | null = null;
    let responseBody: string | null = null;
    let delivered = false;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
        const res = await fetch(merchant.webhookUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-QuickPay-Signature': signature,
                'X-QuickPay-Event': eventType,
                'X-QuickPay-Attempt': String(attempt),
            },
            body: rawBody,
            signal: controller.signal,
        });
        responseStatus = res.status;
        delivered = res.ok;
        const text = await res.text();
        responseBody = text.slice(0, 1000);
    } catch (err) {
        responseBody =
            err instanceof Error
                ? err.name === 'AbortError'
                    ? 'Request timed out (5000ms)'
                    : err.message
                : String(err);
    } finally {
        clearTimeout(timeoutId);
    }

    const latencyMs = Date.now() - start;

    const delivery = await db.webhookDelivery.create({
        data: {
            merchantId,
            paymentIntentId,
            eventType,
            targetUrl: merchant.webhookUrl,
            signature,
            requestPayload: payload as Prisma.InputJsonValue,
            responseStatus,
            responseBody,
            latencyMs,
            attempt,
            delivered,
        },
    });

    await db.paymentEvent.create({
        data: {
            paymentIntentId,
            type: delivered ? 'webhook.delivered' : 'webhook.failed',
            actor: 'system',
            detail: `${eventType} → HTTP ${responseStatus ?? 'ERR'} (${latencyMs}ms, attempt #${attempt})`,
        },
    });

    return delivery;
}

/**
 * Replay an existing outbound webhook delivery with a fresh timestamp and signature.
 */
export async function replayWebhookDelivery(deliveryId: string, merchantId: number) {
    const existing = await db.webhookDelivery.findFirst({
        where: { id: deliveryId, merchantId },
    });

    if (!existing) {
        throw Errors.notFound('Webhook delivery');
    }

    const maxAttemptResult = await db.webhookDelivery.aggregate({
        where: {
            merchantId,
            paymentIntentId: existing.paymentIntentId,
            eventType: existing.eventType,
        },
        _max: { attempt: true },
    });

    const nextAttempt = (maxAttemptResult._max.attempt ?? existing.attempt) + 1;

    return dispatchMerchantWebhook(
        merchantId,
        existing.paymentIntentId,
        existing.eventType as OutboundWebhookEventType,
        {},
        nextAttempt,
        existing.requestPayload as Record<string, unknown>
    );
}
