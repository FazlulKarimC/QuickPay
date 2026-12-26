import { z } from 'zod';
import db from '@repo/db/client';
import { ApiError, Errors } from '../../../../lib/api-error';
import { requireMerchantSession } from '../../../../lib/session-auth';
import { validateWebhookUrl } from '../../../../lib/services/webhooks';
import { formatZodErrors, parseBody } from '../../../../lib/validations/payment';

const UpdateWebhookSchema = z.object({
    webhookUrl: z.string().trim().max(300).nullable(),
});

export async function POST(request: Request) {
    try {
        const merchant = await requireMerchantSession();
        const parsed = await parseBody(request, UpdateWebhookSchema);
        if (!parsed.success) {
            throw Errors.validationError(formatZodErrors(parsed.errors));
        }

        const nextUrl = parsed.data.webhookUrl || null;
        if (nextUrl) {
            const check = validateWebhookUrl(nextUrl);
            if (!check.valid) {
                throw Errors.validationError({ webhookUrl: [check.reason] });
            }
        }

        const updated = await db.merchant.update({
            where: { id: merchant.id },
            data: { webhookUrl: nextUrl },
            select: { webhookUrl: true },
        });

        return Response.json(updated);
    } catch (error) {
        if (error instanceof ApiError) return error.toResponse();
        console.error('[Console Update Webhook] Error:', error);
        return Errors.internal().toResponse();
    }
}
