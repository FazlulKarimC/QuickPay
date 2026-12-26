import { withApiAuth } from '../../../../lib/api-auth';
import { Errors } from '../../../../lib/api-error';
import { cancelPayment } from '../../../../lib/services/payment';

export const POST = withApiAuth(async (_request, { merchant, params }) => {
    const resolved = await params;
    const id = resolved?.id;
    if (!id) {
        throw Errors.validationError({ id: ['Missing payment intent ID'] });
    }
    const paymentIntent = await cancelPayment(id, merchant.id, 'merchant_api');
    return Response.json(paymentIntent);
});
