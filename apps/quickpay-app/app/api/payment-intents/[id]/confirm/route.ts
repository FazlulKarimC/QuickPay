import { withApiAuth } from '../../../../lib/api-auth';
import { Errors } from '../../../../lib/api-error';
import { handleIdempotentRequest } from '../../../../lib/idempotency';
import {
    ConfirmPaymentSchema,
    formatZodErrors,
    parseBody,
} from '../../../../lib/validations/payment';
import { confirmPayment } from '../../../../lib/services/payment';

export const POST = withApiAuth(async (request, { merchant, params }) => {
    const resolved = await params;
    const id = resolved?.id;
    if (!id) {
        throw Errors.validationError({ id: ['Missing payment intent ID'] });
    }

    const parsed = await parseBody(request, ConfirmPaymentSchema);
    if (!parsed.success) {
        throw Errors.validationError(formatZodErrors(parsed.errors));
    }

    const origin = new URL(request.url).origin;

    return handleIdempotentRequest(
        request,
        merchant.id,
        `POST /api/payment-intents/${id}/confirm`,
        parsed.data,
        async () => {
            const paymentIntent = await confirmPayment(id, merchant.id, parsed.data, 'merchant_api', origin);
            return { statusCode: 200, body: paymentIntent };
        }
    );
});
