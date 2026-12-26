import { NextRequest, NextResponse, after } from 'next/server';
import crypto from 'crypto';
import {
    generateEventId,
    getBankWebhookSecret,
    signWebhookPayload,
} from '../../../lib/crypto';
import { FAILURE_MESSAGES, type TestOutcome } from '../../../lib/state-machine';
import { validateWebhookUrl } from '../../../lib/services/webhooks';

const BANK_DELAY_MS = Math.min(
    Math.max(parseInt(process.env.BANK_DELAY_MS || '900', 10), 100),
    5000
);

interface ProcessRequest {
    paymentIntentId: string;
    amount: number;
    method: string;
    testOutcome?: TestOutcome;
    callbackUrl: string;
}

function generateBankReference(): string {
    return `BNK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

async function deliverBankCallback(
    paymentIntentId: string,
    testOutcome: TestOutcome,
    callbackUrl: string
) {
    await new Promise((resolve) => setTimeout(resolve, BANK_DELAY_MS));

    const succeeded = testOutcome === 'succeed';
    const payload = {
        eventId: generateEventId('evt_bnk'),
        paymentIntentId,
        status: succeeded ? ('succeeded' as const) : ('failed' as const),
        processedAt: new Date().toISOString(),
        ...(succeeded
            ? { bankReference: generateBankReference() }
            : { failureReason: FAILURE_MESSAGES[testOutcome] || 'Payment declined' }),
    };

    const rawBody = JSON.stringify(payload);
    const ts = Math.floor(Date.now() / 1000);
    const signature = signWebhookPayload(getBankWebhookSecret(), ts, rawBody);

    try {
        const res = await fetch(callbackUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Bank-Signature': signature,
                'X-Bank-Simulator': 'true',
            },
            body: rawBody,
        });
        if (!res.ok) {
            console.error(`[Bank Simulator] Callback returned ${res.status}`);
        }
    } catch (err) {
        console.error('[Bank Simulator] Failed to deliver callback:', err);
    }
}

export async function POST(request: NextRequest) {
    const internalSecret = request.headers.get('X-Bank-Internal-Secret');
    const expectedSecret = getBankWebhookSecret();

    if (
        !internalSecret ||
        internalSecret.length !== expectedSecret.length ||
        !crypto.timingSafeEqual(Buffer.from(internalSecret), Buffer.from(expectedSecret))
    ) {
        return NextResponse.json(
            { error: { code: 'unauthorized', message: 'Invalid internal simulator secret' } },
            { status: 401 }
        );
    }

    let body: ProcessRequest;
    try {
        body = (await request.json()) as ProcessRequest;
    } catch {
        return NextResponse.json(
            { error: { code: 'validation_error', message: 'Invalid JSON body' } },
            { status: 400 }
        );
    }

    const { paymentIntentId, amount, method, callbackUrl } = body;
    const testOutcome: TestOutcome = body.testOutcome || 'succeed';

    if (!paymentIntentId || !amount || !method || !callbackUrl) {
        return NextResponse.json(
            {
                error: {
                    code: 'validation_error',
                    message: 'Missing required fields: paymentIntentId, amount, method, callbackUrl',
                },
            },
            { status: 400 }
        );
    }

    const urlValidation = validateWebhookUrl(callbackUrl);
    if (!urlValidation.valid) {
        return NextResponse.json(
            { error: { code: 'validation_error', message: `Invalid callback URL: ${urlValidation.reason}` } },
            { status: 400 }
        );
    }

    after(async () => {
        await deliverBankCallback(paymentIntentId, testOutcome, callbackUrl);
    });

    return NextResponse.json({
        received: true,
        paymentIntentId,
        testOutcome,
        estimatedDelayMs: BANK_DELAY_MS,
    });
}
