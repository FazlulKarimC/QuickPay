import { withApiAuth } from '../../lib/api-auth';
import { Errors } from '../../lib/api-error';
import { handleIdempotentRequest } from '../../lib/idempotency';
import {
    CreatePaymentIntentSchema,
    ListPaymentIntentsQuerySchema,
    parseBody,
    parseQuery,
    formatZodErrors,
} from '../../lib/validations/payment';
import { createPaymentIntent, listPaymentIntents } from '../../lib/services/payment';

export const POST = withApiAuth(async (request, { merchant }) => {
    const parsed = await parseBody(request, CreatePaymentIntentSchema);
    if (!parsed.success) {
        throw Errors.validationError(formatZodErrors(parsed.errors));
    }

    return handleIdempotentRequest(
        request,
        merchant.id,
        'POST /api/payment-intents',
        parsed.data,
        async () => {
            const paymentIntent = await createPaymentIntent(merchant.id, parsed.data, 'merchant_api');
            return { statusCode: 201, body: paymentIntent };
        }
    );
});

export const GET = withApiAuth(async (request, { merchant }) => {
    const url = new URL(request.url);
    const parsed = parseQuery(url.searchParams, ListPaymentIntentsQuerySchema);
    if (!parsed.success) {
        throw Errors.validationError(formatZodErrors(parsed.errors));
    }
    const result = await listPaymentIntents(merchant.id, parsed.data);
    return Response.json(result);
});
