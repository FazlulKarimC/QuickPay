import { NextResponse } from 'next/server';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import db from '@repo/db/client';
import { generateApiKey, generateWebhookSecret } from '../../../lib/crypto';
import { LEDGER_ACCOUNT_DEFS } from '../../../lib/services/ledger';
import { formatZodErrors, parseBody } from '../../../lib/validations/payment';

const RegisterSchema = z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().email('Valid email required').toLowerCase(),
    password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

export async function POST(request: Request) {
    const parsed = await parseBody(request, RegisterSchema);
    if (!parsed.success) {
        return NextResponse.json(
            {
                error: {
                    code: 'validation_error',
                    message: 'Request validation failed',
                    details: formatZodErrors(parsed.errors),
                },
            },
            { status: 400 }
        );
    }

    const existing = await db.merchant.findUnique({
        where: { email: parsed.data.email },
        select: { id: true },
    });
    if (existing) {
        return NextResponse.json(
            {
                error: {
                    code: 'validation_error',
                    message: 'A merchant account with this email already exists',
                },
            },
            { status: 409 }
        );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const { rawKey, prefix, hash } = generateApiKey();
    const webhookSecret = generateWebhookSecret();
    const baseUrl = (process.env.NEXTAUTH_URL || new URL(request.url).origin).replace(/\/$/, '');

    const merchant = await db.merchant.create({
        data: {
            name: parsed.data.name,
            email: parsed.data.email,
            password: passwordHash,
            apiKeyPrefix: prefix,
            apiKeyHash: hash,
            webhookSecret,
            webhookUrl: `${baseUrl}/api/sandbox/webhook-sink`,
            ledgerAccounts: {
                create: LEDGER_ACCOUNT_DEFS.map((def) => ({
                    code: def.code,
                    name: def.name,
                    type: def.type,
                    currency: 'INR',
                    balance: 0,
                })),
            },
        },
        select: {
            id: true,
            name: true,
            email: true,
            apiKeyPrefix: true,
        },
    });

    return NextResponse.json(
        {
            merchant,
            apiKey: rawKey,
        },
        { status: 201 }
    );
}
