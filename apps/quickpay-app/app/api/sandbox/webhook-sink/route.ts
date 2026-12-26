import { NextRequest, NextResponse } from 'next/server';
import db from '@repo/db/client';
import { verifyWebhookSignature } from '../../../lib/crypto';

/**
 * Built-in sandbox merchant webhook receiver.
 * Verifies X-QuickPay-Signature against the merchant's webhookSecret so
 * outbound webhooks work out-of-the-box with zero external tunneling setup.
 */
export async function POST(request: NextRequest) {
    const rawBody = await request.text();
    const signature = request.headers.get('X-QuickPay-Signature');

    let payload: { merchantId?: number; type?: string; id?: string };
    try {
        payload = JSON.parse(rawBody);
    } catch {
        return NextResponse.json({ verified: false, error: 'Invalid JSON' }, { status: 400 });
    }

    if (!payload.merchantId) {
        return NextResponse.json({ verified: false, error: 'Missing merchantId' }, { status: 400 });
    }

    const merchant = await db.merchant.findUnique({
        where: { id: Number(payload.merchantId) },
        select: { webhookSecret: true },
    });

    if (!merchant) {
        return NextResponse.json({ verified: false, error: 'Unknown merchant' }, { status: 404 });
    }

    const check = verifyWebhookSignature(merchant.webhookSecret, signature, rawBody);
    if (!check.valid) {
        return NextResponse.json(
            { verified: false, reason: check.reason },
            { status: 401 }
        );
    }

    return NextResponse.json({
        verified: true,
        eventId: payload.id ?? null,
        eventType: payload.type ?? null,
        receivedAt: new Date().toISOString(),
    });
}
