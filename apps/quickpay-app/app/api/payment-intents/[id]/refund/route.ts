import { withApiAuth } from '../../../../lib/api-auth';
import { Errors } from '../../../../lib/api-error';
import { handleIdempotentRequest } from '../../../../lib/idempotency';
import { refundPayment } from '../../../../lib/services/payment';

export const POST = withApiAuth(async (request, { merchant, params }) => {
    const resolved = await params;
    const id = resolved?.id;
    if (!id) {
        throw Errors.validationError({ id: ['Missing payment intent ID'] });
    }

    return handleIdempotentRequest(
        request,
        merchant.id,
        `POST /api/payment-intents/${id}/refund`,
        { id },
        async () => {
            const paymentIntent = await refundPayment(id, merchant.id, 'merchant_api');
            return { statusCode: 200, body: paymentIntent };
        }
    );
});
