import db from '@repo/db/client';
import { ApiError, Errors } from '../../../../lib/api-error';
import { generateApiKey } from '../../../../lib/crypto';
import { requireMerchantSession } from '../../../../lib/session-auth';

export async function POST() {
    try {
        const merchant = await requireMerchantSession();
        const { rawKey, prefix, hash } = generateApiKey();

        await db.merchant.update({
            where: { id: merchant.id },
            data: {
                apiKeyPrefix: prefix,
                apiKeyHash: hash,
            },
        });

        return Response.json({
            apiKey: rawKey,
            apiKeyPrefix: prefix,
        });
    } catch (error) {
        if (error instanceof ApiError) return error.toResponse();
        console.error('[Console Rotate Key] Error:', error);
        return Errors.internal().toResponse();
    }
}
