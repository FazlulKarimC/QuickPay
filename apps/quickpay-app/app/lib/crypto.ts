/**
 * Cryptographic helpers for API keys, webhook signatures, IDs, and idempotency hashing.
 */

import crypto from 'crypto';

/**
 * Compute lowercase hex SHA-256 hash of a string.
 */
export function sha256Hex(input: string): string {
    return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

/**
 * Canonical JSON serialization (recursively sorts object keys) for stable payload hashing.
 */
export function canonicalJson(value: unknown): string {
    if (value === null || value === undefined) {
        return JSON.stringify(value ?? null);
    }
    if (typeof value !== 'object') {
        return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
        return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
    }
    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const pairs: string[] = [];
    for (const key of sortedKeys) {
        const val = record[key];
        if (val !== undefined) {
            pairs.push(`${JSON.stringify(key)}:${canonicalJson(val)}`);
        }
    }
    return `{${pairs.join(',')}}`;
}

/**
 * Compute deterministic SHA-256 hash of a request payload.
 */
export function hashRequestPayload(payload: unknown): string {
    return sha256Hex(canonicalJson(payload));
}

/**
 * Generate a test API key and return both the raw key (shown once) and its hashed DB fields.
 */
export function generateApiKey(): {
    rawKey: string;
    prefix: string;
    hash: string;
} {
    const rawKey = `qp_test_${crypto.randomBytes(16).toString('hex')}`;
    return {
        rawKey,
        prefix: rawKey.slice(0, 12),
        hash: sha256Hex(rawKey),
    };
}

/**
 * Hash a raw merchant API key for storage or lookup.
 */
export function hashApiKey(rawKey: string): string {
    return sha256Hex(rawKey.trim());
}

/**
 * Generate a merchant webhook signing secret.
 */
export function generateWebhookSecret(): string {
    return `whsec_${crypto.randomBytes(16).toString('hex')}`;
}

export function generatePaymentIntentId(): string {
    return `pi_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateClientSecret(): string {
    return `pi_secret_${crypto.randomBytes(16).toString('hex')}`;
}

export function generateJournalId(prefix = 'jnl'): string {
    return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateEventId(prefix = 'evt'): string {
    return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

/**
 * Sign a raw webhook body using HMAC-SHA256 in Stripe-style `t=<ts>,v1=<hex>` format.
 */
export function signWebhookPayload(
    secret: string,
    timestampSec: number,
    rawBody: string
): string {
    const signedContent = `${timestampSec}.${rawBody}`;
    const signature = crypto
        .createHmac('sha256', secret)
        .update(signedContent, 'utf8')
        .digest('hex');
    return `t=${timestampSec},v1=${signature}`;
}

export interface SignatureVerificationResult {
    valid: boolean;
    reason?: 'missing_header' | 'malformed_header' | 'timestamp_expired' | 'invalid_signature';
    timestamp?: number;
}

/**
 * Verify a `t=<ts>,v1=<hex>` webhook signature header using constant-time comparison.
 */
export function verifyWebhookSignature(
    secret: string,
    header: string | null | undefined,
    rawBody: string,
    toleranceSec = 300,
    nowSec = Math.floor(Date.now() / 1000)
): SignatureVerificationResult {
    if (!header) {
        return { valid: false, reason: 'missing_header' };
    }

    const parts = header.split(',').map((p) => p.trim());
    let timestampStr: string | undefined;
    let sigHex: string | undefined;

    for (const part of parts) {
        const eqIdx = part.indexOf('=');
        if (eqIdx === -1) continue;
        const k = part.slice(0, eqIdx).trim();
        const v = part.slice(eqIdx + 1).trim();
        if (k === 't') timestampStr = v;
        if (k === 'v1') sigHex = v;
    }

    if (!timestampStr || !sigHex || !/^\d+$/.test(timestampStr) || !/^[0-9a-f]{64}$/i.test(sigHex)) {
        return { valid: false, reason: 'malformed_header' };
    }

    const timestamp = Number(timestampStr);
    if (Math.abs(nowSec - timestamp) > toleranceSec) {
        return { valid: false, reason: 'timestamp_expired', timestamp };
    }

    const expectedSig = crypto
        .createHmac('sha256', secret)
        .update(`${timestamp}.${rawBody}`, 'utf8')
        .digest('hex');

    const providedBuf = Buffer.from(sigHex.toLowerCase(), 'hex');
    const expectedBuf = Buffer.from(expectedSig.toLowerCase(), 'hex');

    if (providedBuf.length !== expectedBuf.length) {
        return { valid: false, reason: 'invalid_signature', timestamp };
    }

    if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
        return { valid: false, reason: 'invalid_signature', timestamp };
    }

    return { valid: true, timestamp };
}

/**
 * Shared secret for authenticating internal bank simulator -> gateway webhooks.
 */
export function getBankWebhookSecret(): string {
    const secret = process.env.BANK_WEBHOOK_SECRET || process.env.NEXTAUTH_SECRET;
    if (secret) return secret;
    if (process.env.NODE_ENV === 'production') {
        throw new Error('BANK_WEBHOOK_SECRET or NEXTAUTH_SECRET must be set in production');
    }
    return 'dev_bank_webhook_secret';
}
