import { describe, expect, it } from 'vitest';
import {
    generateApiKey,
    hashApiKey,
    hashRequestPayload,
    signWebhookPayload,
    verifyWebhookSignature,
} from '../app/lib/crypto';

describe('crypto helpers', () => {
    it('verifies a valid HMAC-SHA256 webhook signature', () => {
        const secret = 'whsec_test_12345';
        const nowSec = 1700000000;
        const body = JSON.stringify({ eventId: 'evt_1', status: 'succeeded' });
        const header = signWebhookPayload(secret, nowSec, body);

        const result = verifyWebhookSignature(secret, header, body, 300, nowSec + 30);
        expect(result.valid).toBe(true);
        expect(result.timestamp).toBe(nowSec);
    });

    it('rejects a tampered payload', () => {
        const secret = 'whsec_test_12345';
        const nowSec = 1700000000;
        const body = JSON.stringify({ amount: 1000 });
        const header = signWebhookPayload(secret, nowSec, body);

        const tampered = JSON.stringify({ amount: 99999 });
        const result = verifyWebhookSignature(secret, header, tampered, 300, nowSec + 10);
        expect(result.valid).toBe(false);
        expect(result.reason).toBe('invalid_signature');
    });

    it('rejects an expired webhook timestamp', () => {
        const secret = 'whsec_test_12345';
        const nowSec = 1700000000;
        const body = JSON.stringify({ ok: true });
        const header = signWebhookPayload(secret, nowSec, body);

        const result = verifyWebhookSignature(secret, header, body, 300, nowSec + 301);
        expect(result.valid).toBe(false);
        expect(result.reason).toBe('timestamp_expired');
    });

    it('rejects missing and malformed signature headers', () => {
        expect(verifyWebhookSignature('sec', null, '{}').reason).toBe('missing_header');
        expect(verifyWebhookSignature('sec', 't=abc,v1=123', '{}').reason).toBe('malformed_header');
    });

    it('produces deterministic request hashes regardless of JSON key order', () => {
        const a = hashRequestPayload({ amount: 5000, currency: 'INR', metadata: { b: 2, a: 1 } });
        const b = hashRequestPayload({ metadata: { a: 1, b: 2 }, currency: 'INR', amount: 5000 });
        const c = hashRequestPayload({ amount: 5001, currency: 'INR', metadata: { a: 1, b: 2 } });

        expect(a).toBe(b);
        expect(a).not.toBe(c);
    });

    it('generates prefixed API keys whose hash matches hashApiKey lookup', () => {
        const key = generateApiKey();
        expect(key.rawKey.startsWith('qp_test_')).toBe(true);
        expect(key.prefix).toBe(key.rawKey.slice(0, 12));
        expect(hashApiKey(`  ${key.rawKey}  `)).toBe(key.hash);
    });

    it('produces distinct API keys on each generation call', () => {
        const first = generateApiKey();
        const second = generateApiKey();
        expect(first.rawKey).not.toBe(second.rawKey);
        expect(first.hash).not.toBe(second.hash);
    });
});
