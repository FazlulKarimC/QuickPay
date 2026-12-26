import { afterEach, describe, expect, it } from 'vitest';
import { validateWebhookUrl } from '../app/lib/services/webhooks';

const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

function setNodeEnv(value: string) {
    (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

afterEach(() => {
    setNodeEnv(ORIGINAL_NODE_ENV ?? 'test');
});

describe('webhook SSRF URL validation', () => {
    it('allows localhost HTTP URLs in non-production and explicitly allowlisted localhost in production', () => {
        setNodeEnv('development');
        expect(validateWebhookUrl('http://localhost:3000/api/sandbox/webhook-sink').valid).toBe(true);
        expect(validateWebhookUrl('http://127.0.0.1:3000/api/webhooks/bank').valid).toBe(true);

        setNodeEnv('production');
        expect(validateWebhookUrl('http://localhost:3000/api/webhooks/bank').valid).toBe(true);
    });

    it('blocks metadata IPs, private RFC1918 ranges, and non-HTTP schemes', () => {
        setNodeEnv('production');
        expect(validateWebhookUrl('https://169.254.169.254/latest/meta-data/').valid).toBe(false);
        expect(validateWebhookUrl('https://10.0.0.1/hook').valid).toBe(false);
        expect(validateWebhookUrl('https://192.168.1.10/hook').valid).toBe(false);
        expect(validateWebhookUrl('file:///etc/passwd').valid).toBe(false);
    });

    it('requires HTTPS for non-local domains in production', () => {
        setNodeEnv('production');
        const httpExternal = validateWebhookUrl('http://merchant.example.com/webhooks');
        expect(httpExternal.valid).toBe(false);
        if (!httpExternal.valid) {
            expect(httpExternal.reason).toContain('HTTPS');
        }
        expect(validateWebhookUrl('https://merchant.example.com/webhooks').valid).toBe(true);
    });
});
