import { NextRequest, NextResponse } from 'next/server';
import { processBankWebhook } from '../../../lib/services/payment';

export async function POST(request: NextRequest) {
    try {
        const rawBody = await request.text();
        const signatureHeader = request.headers.get('X-Bank-Signature');
        const result = await processBankWebhook(rawBody, signatureHeader);
        return NextResponse.json(result.body, { status: result.status });
    } catch (error) {
        console.error('[Bank Webhook] Unhandled error:', error);
        return NextResponse.json(
            { error: { code: 'internal_error', message: 'Internal server error' } },
            { status: 500 }
        );
    }
}
