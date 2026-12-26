import { ApiError, Errors } from '../../../lib/api-error';
import { requireMerchantSession } from '../../../lib/session-auth';
import { createPaymentIntent } from '../../../lib/services/payment';
import {
    CreatePaymentIntentSchema,
    formatZodErrors,
    parseBody,
} from '../../../lib/validations/payment';

export async function POST(request: Request) {
    try {
        const merchant = await requireMerchantSession();
        const parsed = await parseBody(request, CreatePaymentIntentSchema);
        if (!parsed.success) {
            throw Errors.validationError(formatZodErrors(parsed.errors));
        }
        const intent = await createPaymentIntent(merchant.id, parsed.data, 'console');
        return Response.json(intent, { status: 201 });
    } catch (error) {
        if (error instanceof ApiError) return error.toResponse();
        console.error('[Console Create PI] Error:', error);
        return Errors.internal().toResponse();
    }
}
