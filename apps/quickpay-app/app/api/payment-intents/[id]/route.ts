import { withApiAuth } from '../../../lib/api-auth';
import { Errors } from '../../../lib/api-error';
import { getPaymentIntentDetail } from '../../../lib/services/payment';

export const GET = withApiAuth(async (_request, { merchant, params }) => {
    const resolved = await params;
    const id = resolved?.id;
    if (!id) {
        throw Errors.validationError({ id: ['Missing payment intent ID'] });
    }
    const detail = await getPaymentIntentDetail(id, merchant.id);
    return Response.json(detail);
});
